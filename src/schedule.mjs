import { reminderNotification } from './messages.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/**
 * A reminder that is due is still sent within these days, e.g. after an outage. Older releases stay
 * quiet, so switching reminders on does not write to everybody with an old open questionnaire.
 */
export const CATCH_UP_DAYS = 7;

/** Nobody gets a reminder at night: sent from 8:00 to 19:59 German time. */
const SEND_FROM = 8;
const SEND_UNTIL = 20;
const germanHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' });

const isDaytime = (time) => {
	const hour = Number(germanHour.format(new Date(time)));
	return hour >= SEND_FROM && hour < SEND_UNTIL;
};

/**
 * The add-on's own schedule: once an hour it reminds the clients who have not sent a released
 * questionnaire after its `remindAfterDays`. What was sent is in the database, so a restart or a
 * second replica sends nothing twice. It shares the one reminder with the counsellor's button.
 */
export const createSchedule = ({ store, host, now = () => Date.now(), log = console }) => {
	const remind = async (questionnaire, assignment) => {
		// Claimed before it is sent; false when a counsellor or another replica was faster.
		if (!(await store.markReminded(assignment.id, new Date(now()).toISOString()))) {
			return false;
		}
		const { title, invitation } = questionnaire.definition;
		let sent = false;
		try {
			sent = await host.notifyUser(
				assignment.tenantId,
				assignment.askerId,
				reminderNotification(assignment.informal === true, title || 'Fragebogen', assignment.id, invitation)
			);
		} finally {
			if (!sent) {
				await store.unmarkReminded(assignment.id);
			}
		}
		return sent;
	};

	/** One run; answers how many reminders were sent and how many failed (tried again next time). */
	const run = async () => {
		const result = { sent: 0, failed: 0 };
		if (!isDaytime(now())) {
			return result;
		}
		for (const questionnaire of await store.active('instrument')) {
			const days = questionnaire.definition?.remindAfterDays;
			if (!days) {
				continue;
			}
			const due = await store.unansweredReleases(questionnaire.id, {
				from: new Date(now() - (days + CATCH_UP_DAYS) * DAY_MS).toISOString(),
				until: new Date(now() - days * DAY_MS).toISOString()
			});
			for (const assignment of due) {
				try {
					result[(await remind(questionnaire, assignment)) ? 'sent' : 'failed'] += 1;
				} catch (error) {
					result.failed += 1;
					log.warn(`reminder of release ${assignment.id} failed: ${error.message}`);
				}
			}
		}
		if (result.sent || result.failed) {
			log.log(`reminders: ${result.sent} sent, ${result.failed} not sent`);
		}
		return result;
	};

	let timer = null;
	let running = null;
	const tick = () => {
		// A slow run is not overtaken by the next one.
		running ??= run()
			.catch((error) => log.warn(`schedule failed: ${error.message}`))
			.finally(() => {
				running = null;
			});
		return running;
	};

	return {
		run,
		start(everyMs = HOUR_MS) {
			tick();
			timer = setInterval(tick, everyMs);
			timer.unref();
		},
		/** Stops the timer and waits for a run in progress. */
		async stop() {
			clearInterval(timer);
			await running;
		}
	};
};
