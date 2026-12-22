// Shared helpers of the UI. React comes from the host on globalThis.__ORISO_ADDON_SHARED__, and in
// the web app the component kit (ADR-034, Storybook "Add-ons/Web kit"). ORISO-Admin has no kit yet:
// there, and on older hosts, the components below fall back to the add-on's own look.

export const { react: React, reactDomClient, kit } = globalThis.__ORISO_ADDON_SHARED__;
export const h = React.createElement;
export const { Fragment, useCallback, useEffect, useMemo, useRef, useState } = React;

const ICONS = {
	add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
	back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
	next: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
	check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
	close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
	delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
	edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
	download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
	eye: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
	up: 'M7.41 15.41 12 10.83l4.59 4.58L18 14l-6-6-6 6z',
	down: 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z',
	chart: 'M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z',
	send: 'M2.01 21 23 12 2.01 3 2 10l15 2-15 2z',
	info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
	survey: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-2 14-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
	saved: 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM10 17l-3.5-3.5 1.41-1.41L10 14.17 15.18 9l1.41 1.41L10 17z'
};

export const icon = (name, extra = {}) =>
	h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true, focusable: 'false', ...extra }, h('path', { d: ICONS[name] }));

export const cx = (...names) => names.filter(Boolean).join(' ');

/** Formal or informal address. */
export const tx = (informal, sie, du) => (informal ? du : sie);

export const formatDate = (iso, withTime = false) =>
	iso
		? new Date(iso).toLocaleString('de', {
				day: '2-digit',
				month: '2-digit',
				year: 'numeric',
				...(withTime ? { hour: '2-digit', minute: '2-digit' } : {})
			})
		: '';

export const newId = () =>
	(globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`)
		.replace(/-/g, '')
		.slice(0, 10);

/** Shows a message through the host's notifications. */
export const tell = (notify, type, text) => {
	if (typeof notify === 'function') {
		notify({ type, text });
	}
};

/** Reads the JSON body of a response; throws with the server's message when not ok. */
export const readResponse = async (response) => {
	const body = response.headers.get('content-type')?.includes('json') ? await response.json() : null;
	if (!response.ok) {
		throw Object.assign(new Error(body?.message ?? body?.error ?? `HTTP ${response.status}`), {
			status: response.status,
			body
		});
	}
	return body;
};

export const requestJson = (api, path, method = 'GET', body) =>
	api(path, {
		method,
		...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
	}).then(readResponse);

export const useJson = (api, path) => {
	const [state, setState] = useState({ loading: true, data: null, error: null });
	const reload = useCallback(
		() =>
			requestJson(api, path).then(
				(data) => setState({ loading: false, data, error: null }),
				(error) => setState((previous) => ({ loading: false, data: previous.data, error: error.message }))
			),
		[api, path]
	);
	useEffect(() => {
		reload();
	}, [reload]);
	return [state, reload, setState];
};

/**
 * The app's inner view as a path (contract location and history): from the host's `location`
 * when it passes one, else kept in state, so the same code runs on older hosts. Notification
 * params become a path once (`fromParams`), so a reload keeps the view. `go('')` is the main page.
 */
export const useAppPath = ({ location, navigateApp, params }, fromParams) => {
	const routed = Boolean(location && typeof navigateApp === 'function');
	const [own, setOwn] = useState(() => (routed ? '' : (fromParams(params ?? {}) ?? '')));
	const pending = routed && location.path === '' ? fromParams(location.params ?? {}) : null;
	useEffect(() => {
		if (pending) {
			navigateApp(pending, { replace: true });
		}
	}, [pending, navigateApp]);
	const path = routed ? location.path || pending || '' : own;
	const go = useCallback((to, options) => (routed ? navigateApp(to, options) : setOwn(to)), [routed, navigateApp]);
	return [path, go];
};

/** A path segment holding an id; null when it is not one (the path is untrusted input). */
export const idSegment = (value) => (typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value) ? value : null);

/** The kit's variant per kind; kinds without one ("danger", admin only) keep the own button. */
const KIT_VARIANT = { filled: 'primary', outlined: 'secondary', text: 'link' };

/** `compact`: the small outlined button for rows of a list. */
export function Button({ kind = 'filled', compact = false, iconName, children, className, ...rest }) {
	if (kit && KIT_VARIANT[kind]) {
		return h(
			kit.Button,
			{ variant: compact ? 'tertiary' : KIT_VARIANT[kind], ...rest },
			h('span', { className: 'bf-btn-content' }, iconName ? icon(iconName) : null, h('span', null, children))
		);
	}
	return h(
		'button',
		{ type: 'button', className: cx('bf-btn', `bf-btn--${kind}`, className), ...rest },
		iconName ? icon(iconName) : null,
		children
	);
}

export function IconButton({ iconName, label, ...rest }) {
	return h('button', { type: 'button', className: 'bf-icon-btn', 'aria-label': label, title: label, ...rest }, icon(iconName));
}

/** An info button whose explanation opens on hover, keyboard focus or tap, and closes on Escape. */
export function InfoTip({ label, children }) {
	const [open, setOpen] = useState(false);
	const [id] = useState(newId);
	return h(
		'span',
		{ className: 'bf-tip', onMouseEnter: () => setOpen(true), onMouseLeave: () => setOpen(false) },
		h(
			'button',
			{
				type: 'button',
				className: 'bf-icon-btn',
				'aria-label': label,
				'aria-describedby': id,
				onClick: () => setOpen(true),
				onFocus: () => setOpen(true),
				onBlur: () => setOpen(false),
				onKeyDown: (e) => {
					if (e.key === 'Escape' && open) {
						e.stopPropagation();
						setOpen(false);
					}
				}
			},
			icon('info')
		),
		h('span', { id, role: 'tooltip', className: 'bf-tip__text', hidden: !open }, children)
	);
}

/** `title` is the message in short; `children` the longer text, if any. */
export function Notice({ kind = 'info', title, children }) {
	if (kit) {
		return h('div', { role: kind === 'error' ? 'alert' : 'status' }, h(kit.Notice, { type: kind, title }, children));
	}
	return h('div', { className: cx('bf-notice', `bf-notice--${kind}`), role: kind === 'error' ? 'alert' : 'status' }, icon('info'), h('div', null, title ? h('div', { className: children ? 'bf-notice__title' : undefined }, title) : null, children));
}

export function Loading() {
	if (kit) {
		return h(kit.Spinner);
	}
	return h('div', { className: 'bf-loading', role: 'status' }, h('span', { className: 'bf-spinner' }), 'Wird geladen …');
}

/** A surface. The kit's card brings no padding or background of its own, so `bf-card` stays inside. */
export function Card({ className, children }) {
	const content = h('div', { className: cx('bf-card', className) }, children);
	return kit ? h(kit.Card, null, content) : content;
}

/** The heading of a view (level 2) or of a part of it (level 3). */
export function Title({ level = 2, children }) {
	if (kit) {
		return h(kit.Headline, { level, styleLevel: level === 2 ? 3 : 4 }, String(children ?? ''));
	}
	return h(`h${level}`, { className: level === 2 ? 'bf-title' : 'bf-subtitle' }, children);
}

export const STATUS_LABEL = {
	new: 'Neu',
	open: 'Noch nicht begonnen',
	in_progress: 'Begonnen',
	submitted: 'Ausgefüllt',
	declined: 'Nicht teilgenommen'
};

export function StatusChip({ status }) {
	return h('span', { className: cx('bf-chip', `bf-chip--${status}`) }, STATUS_LABEL[status] ?? status);
}
