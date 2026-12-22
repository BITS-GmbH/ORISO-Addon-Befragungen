// Styles of the add-on, scoped to `.bf`. Colours come from the host's Material 3 tokens (`--m3-*`,
// set per Träger) with the DigiSucht colours as fallback. Buttons, notices and headings come from the
// host's web kit where there is one; their `bf-` styles are for hosts without (ORISO-Admin).

export const CSS = `
.bf {
	--bf-primary: var(--m3-primary, #225e65);
	--bf-on-primary: var(--m3-on-primary, #fff);
	--bf-surface: var(--m3-surface-container-lowest, #fff);
	--bf-surface-low: var(--m3-surface-container-low, #f4f6f7);
	--bf-surface-high: var(--m3-surface-container-high, #e7eaec);
	--bf-primary-soft: color-mix(in srgb, var(--bf-primary) 12%, var(--bf-surface));
	--bf-text: var(--m3-on-surface, #1a1c1e);
	--bf-muted: var(--m3-on-surface-variant, #545f63);
	--bf-outline: var(--m3-outline, #8a9599);
	--bf-outline-soft: var(--m3-outline-variant, #d6dcde);
	--bf-error: var(--m3-error, #b3261e);
	--bf-success: var(--m3-success, #2e7d32);
	--bf-warning: #8a5a00;
	container-type: inline-size;
	width: 100%;
	color: var(--bf-text);
	font: inherit;
	font-size: 15px;
	line-height: 1.5;
	box-sizing: border-box;
}
.bf--narrow { max-width: 820px; }
.bf *, .bf *::before, .bf *::after { box-sizing: border-box; }
.bf h2, .bf h3, .bf h4, .bf p { margin: 0; }
.bf svg { width: 20px; height: 20px; fill: currentColor; flex: none; }
.bf-stack { display: flex; flex-direction: column; gap: 16px; }
.bf-stack--tight { gap: 8px; }
.bf-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.bf-row--end { justify-content: flex-end; }
.bf-row--between { justify-content: space-between; }
.bf-grow { flex: 1 1 auto; min-width: 0; }
.bf-card {
	background: var(--bf-surface);
	border: 1px solid var(--bf-outline-soft);
	border-radius: 16px;
	padding: 20px 24px;
}
.bf-card--tinted { background: var(--bf-surface-low); }
.bf-card--compact { padding: 14px 16px; border-radius: 12px; }
.bf-title { font-size: 22px; font-weight: 700; line-height: 1.3; }
.bf-subtitle { font-size: 17px; font-weight: 600; line-height: 1.35; }
.bf-overline { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--bf-muted); }
.bf-muted { color: var(--bf-muted); }
.bf-small { font-size: 13px; }
.bf-pre { white-space: pre-wrap; overflow-wrap: anywhere; }

/* The kit's buttons are at least 200px wide, too much for side panels and text buttons. */
.bf .button__item { min-width: 120px; }
.bf .button__tertiary, .bf .button__link { min-width: 0; }
.bf .button__link { height: auto; min-height: 32px; padding: 0 8px; }
.bf .button__link svg { margin-right: 0; }
.bf .button__wrapper { flex: none; max-width: 100%; }
.bf-btn-content { display: inline-flex; white-space: nowrap; vertical-align: middle; align-items: center; justify-content: center; gap: 8px; }
.bf-btn-content svg { width: 18px; height: 18px; }

.bf-btn {
	display: inline-flex; align-items: center; justify-content: center; gap: 8px;
	min-height: 40px; padding: 8px 20px; border-radius: 999px;
	font: inherit; font-weight: 600; font-size: 14px;
	border: 1px solid transparent; cursor: pointer; white-space: nowrap;
	transition: background-color .15s, border-color .15s, color .15s;
}
.bf-btn svg { width: 18px; height: 18px; }
.bf-btn--filled { background: var(--bf-primary); color: var(--bf-on-primary); }
.bf-btn--filled:hover { background: color-mix(in srgb, var(--bf-primary) 88%, #000); }
.bf-btn--outlined { background: transparent; color: var(--bf-primary); border-color: var(--bf-outline); }
.bf-btn--outlined:hover, .bf-btn--text:hover { background: var(--bf-primary-soft); }
.bf-btn--text { background: transparent; color: var(--bf-primary); padding: 8px 12px; }
.bf-btn--danger { background: transparent; color: var(--bf-error); border-color: color-mix(in srgb, var(--bf-error) 50%, transparent); }
.bf-btn--danger:hover { background: color-mix(in srgb, var(--bf-error) 8%, transparent); }
.bf-btn:disabled { opacity: .45; cursor: default; }
.bf-icon-btn {
	display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 50%;
	border: 0; background: transparent; color: var(--bf-muted); cursor: pointer;
}
.bf-icon-btn:hover { background: var(--bf-surface-high); color: var(--bf-text); }
.bf-icon-btn:disabled { opacity: .35; cursor: default; }
.bf-tip { position: relative; display: inline-flex; }
.bf-tip__text {
	position: absolute; top: 100%; right: 0; z-index: 10; width: max-content; max-width: min(360px, 75cqw);
	padding: 10px 12px; border-radius: 8px; background: var(--bf-text); color: var(--bf-surface);
	font-size: 13px; line-height: 1.45; box-shadow: 0 4px 14px rgb(0 0 0 / .25);
}
.bf-tip__text[hidden] { display: none; }
.bf-btn:focus-visible, .bf-icon-btn:focus-visible, .bf-tab:focus-visible, .bf-item:focus-visible,
.bf input:focus-visible, .bf select:focus-visible, .bf textarea:focus-visible {
	outline: 3px solid color-mix(in srgb, var(--bf-primary) 45%, transparent); outline-offset: 2px;
}

/* The kit centres a text shorter than the notice. */
.bf .notice__text { align-self: stretch; }
.bf-notice { display: flex; gap: 10px; align-items: flex-start; padding: 12px 16px; border-radius: 12px; background: var(--bf-primary-soft); }
.bf-notice svg { color: var(--bf-primary); margin-top: 2px; }
.bf-notice__title { font-weight: 700; }
.bf-notice--error { background: color-mix(in srgb, var(--bf-error) 10%, var(--bf-surface)); }
.bf-notice--error svg { color: var(--bf-error); }
.bf-notice--warning { background: color-mix(in srgb, #f0b400 16%, var(--bf-surface)); }
.bf-notice--warning svg { color: var(--bf-warning); }
.bf-notice ul { margin: 4px 0 0; padding-left: 18px; }

.bf-loading { display: flex; align-items: center; gap: 10px; color: var(--bf-muted); padding: 24px 0; }
.bf-spinner { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--bf-outline-soft); border-top-color: var(--bf-primary); animation: bf-spin .8s linear infinite; }
@keyframes bf-spin { to { transform: rotate(360deg); } }

.bf-chip { display: inline-flex; align-items: center; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: var(--bf-surface-high); color: var(--bf-muted); white-space: nowrap; }
.bf-chip--new { background: var(--bf-primary); color: var(--bf-on-primary); }
.bf-chip--in_progress { background: color-mix(in srgb, #f0b400 22%, var(--bf-surface)); color: var(--bf-warning); }
.bf-chip--submitted, .bf-chip--active { background: color-mix(in srgb, var(--bf-success) 14%, var(--bf-surface)); color: var(--bf-success); }
.bf-chip--draft { background: var(--bf-surface-high); color: var(--bf-muted); }
.bf-chip--closed, .bf-chip--declined { background: var(--bf-surface-high); color: var(--bf-muted); }

.bf-list { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
.bf-item {
	display: flex; align-items: center; gap: 14px; width: 100%; text-align: left; font: inherit; color: inherit;
	background: var(--bf-surface); border: 1px solid var(--bf-outline-soft); border-radius: 14px; padding: 14px 18px;
}
button.bf-item { cursor: pointer; }
button.bf-item:hover { border-color: var(--bf-primary); background: var(--bf-primary-soft); }
.bf-item__icon { display: inline-flex; padding: 8px; border-radius: 12px; background: var(--bf-primary-soft); color: var(--bf-primary); }
.bf-item__title { font-weight: 700; }

/* Filling in */
.bf-progress { height: 6px; border-radius: 999px; background: var(--bf-surface-high); overflow: hidden; }
.bf-progress > span { display: block; height: 100%; background: var(--bf-primary); transition: width .2s; }
.bf-question { display: flex; flex-direction: column; gap: 8px; padding: 4px 0; }
.bf-question + .bf-question { border-top: 1px solid var(--bf-outline-soft); padding-top: 16px; }
.bf-question__label { font-weight: 700; }
.bf-question__label .bf-required { color: var(--bf-error); margin-left: 4px; }
.bf-question__help { color: var(--bf-muted); font-size: 14px; white-space: pre-wrap; }
.bf-question--missing .bf-question__label { color: var(--bf-error); }
.bf-question__error { color: var(--bf-error); font-size: 13px; font-weight: 600; }
.bf-input, .bf-select, .bf-textarea {
	font: inherit; color: var(--bf-text); background: var(--bf-surface);
	border: 1px solid var(--bf-outline); border-radius: 8px; padding: 10px 12px; width: 100%;
}
.bf-textarea { min-height: 120px; resize: vertical; }
.bf-input--short { max-width: 220px; }
.bf-input:disabled, .bf-select:disabled, .bf-textarea:disabled { background: var(--bf-surface-low); color: var(--bf-muted); }
.bf-choices { display: flex; flex-direction: column; gap: 6px; }
.bf-choice { display: flex; align-items: flex-start; gap: 10px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--bf-outline-soft); cursor: pointer; }
.bf-choice:hover { background: var(--bf-surface-low); }
.bf-choice input { margin: 3px 0 0; width: 18px; height: 18px; accent-color: var(--bf-primary); flex: none; }
.bf-choice--checked { border-color: var(--bf-primary); background: var(--bf-primary-soft); }
.bf-other { margin: -2px 0 4px 40px; width: calc(100% - 40px); }
.bf-matrix { display: flex; flex-direction: column; gap: 14px; }
.bf-matrix__row { display: flex; flex-direction: column; gap: 6px; padding-bottom: 12px; border-bottom: 1px solid var(--bf-outline-soft); }
.bf-matrix__row:last-child { border-bottom: 0; padding-bottom: 0; }
.bf-matrix__label { font-size: 15px; }
.bf-matrix__options { display: flex; flex-wrap: wrap; gap: 6px; }
.bf-group { font-size: 14px; font-weight: 700; color: var(--bf-muted); margin-top: 10px; }
.bf-group:first-child { margin-top: 0; }
.bf-numbers { display: flex; flex-direction: column; gap: 8px; }
.bf-numbers__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.bf-numbers__label { flex: 1 1 130px; }
.bf-number { display: inline-flex; align-items: center; gap: 8px; min-width: 150px; }
.bf-input--number { width: 88px; }
.bf-choice--pill { align-items: center; padding: 6px 12px; border-radius: 999px; font-size: 14px; }
.bf-choice--pill input { margin: 0; }
.bf-slider input { width: 100%; accent-color: var(--bf-primary); }
.bf-slider--untouched input { opacity: 0.5; }
.bf-slider__labels { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--bf-muted); }
.bf-slider__value { font-weight: 700; color: var(--bf-text); }
.bf-slider--untouched .bf-slider__value { font-weight: 400; font-style: italic; color: var(--bf-muted); }
.bf-saved { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--bf-muted); }
.bf-saved svg { width: 16px; height: 16px; }
.bf-saved--error { color: var(--bf-error); }
.bf-nav { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-top: 8px; }
.bf-demo { border: 2px dashed var(--bf-primary); border-radius: 18px; padding: 12px; }
.bf-demo__label { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-weight: 700; color: var(--bf-primary); padding: 4px 8px 12px; }

/* Answers, read only */
.bf-answers { display: flex; flex-direction: column; gap: 4px; margin: 0; }
.bf-answers__page { margin-top: 12px; }
.bf-answers__page:first-child { margin-top: 0; }
.bf-answers dt { font-weight: 600; margin-top: 8px; }
.bf-answers dd { margin: 0; padding: 6px 12px; border-left: 3px solid var(--bf-primary); background: var(--bf-surface-low); border-radius: 0 8px 8px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.bf-answers__rows { margin: 0; padding-left: 18px; }
.bf-answers__rows .bf-empty { color: var(--bf-muted); font-style: italic; }
.bf-answers dd.bf-empty { color: var(--bf-muted); border-left-color: var(--bf-outline-soft); font-style: italic; }

/* Admin */
.bf-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--bf-outline-soft); flex-wrap: wrap; }
.bf-tab { font: inherit; font-weight: 600; background: none; border: 0; border-bottom: 3px solid transparent; padding: 10px 16px; color: var(--bf-muted); cursor: pointer; }
.bf-tab[aria-selected="true"] { color: var(--bf-primary); border-bottom-color: var(--bf-primary); }
.bf-table { width: 100%; border-collapse: collapse; }
.bf-table th, .bf-table td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--bf-outline-soft); vertical-align: middle; }
.bf-table th { font-size: 12px; text-transform: uppercase; letter-spacing: .05em; color: var(--bf-muted); }
.bf-table td.bf-num { font-variant-numeric: tabular-nums; }
.bf-field { display: flex; flex-direction: column; gap: 6px; }
.bf-field > span { font-weight: 600; font-size: 14px; }
.bf-field > small { color: var(--bf-muted); }
.bf-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
.bf-check { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; }
.bf-check input { width: 18px; height: 18px; accent-color: var(--bf-primary); }
.bf-page-card { border-left: 4px solid var(--bf-primary); }
.bf-q-card { background: var(--bf-surface-low); border: 1px solid var(--bf-outline-soft); border-radius: 12px; padding: 14px 16px; }
.bf-q-card__head { display: flex; align-items: center; gap: 8px; }
.bf-q-card__head .bf-overline { flex: 1 1 auto; }
.bf-option-row { display: flex; gap: 6px; align-items: center; }
.bf-option { display: flex; flex-direction: column; gap: 4px; padding-bottom: 6px; border-bottom: 1px dashed var(--bf-outline-soft); }
.bf-option-extra { gap: 12px; padding-left: 4px; font-size: 13px; }
.bf-input--code { width: 72px; flex: none; }
.bf-input--variable { width: 220px; flex: none; padding: 6px 10px; font-size: 13px; }
.bf-details { border: 1px solid var(--bf-outline-soft); border-radius: 10px; padding: 8px 12px; }
.bf-dropdown > summary { font-weight: 400; }
.bf-criteria-group { border-left: 3px solid var(--bf-outline-soft); padding-left: 12px; }
.bf-ranking { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.bf-ranking .bf-choice { align-items: center; cursor: default; }
.bf-ranking__place { font-weight: 600; min-width: 2ch; }
.bf-details > summary { cursor: pointer; font-size: 14px; font-weight: 600; }
.bf-details[open] > summary { margin-bottom: 10px; }
.bf-condition { padding: 10px 12px; border-radius: 10px; background: var(--bf-primary-soft); }
.bf-condition .bf-row > .bf-select.bf-grow { width: auto; flex: 1 1 200px; min-width: 0; }
.bf-bars { display: flex; flex-direction: column; gap: 6px; }
.bf-bar { display: grid; grid-template-columns: minmax(120px, 2fr) 3fr auto; gap: 10px; align-items: center; }
.bf-bar__track { height: 12px; border-radius: 999px; background: var(--bf-surface-high); overflow: hidden; }
.bf-bar__fill { display: block; height: 100%; background: var(--bf-primary); }
.bf-bar__value { font-variant-numeric: tabular-nums; font-size: 13px; color: var(--bf-muted); min-width: 64px; text-align: right; }
.bf-texts { max-height: 260px; overflow: auto; display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.bf-texts li { padding: 6px 10px; background: var(--bf-surface-low); border-radius: 8px; white-space: pre-wrap; overflow-wrap: anywhere; }

@container (max-width: 560px) {
	li.bf-item { flex-wrap: wrap; gap: 10px; }
	li.bf-item > .bf-grow { flex-basis: 100%; }
	.bf-card { padding: 16px; }
	.bf-bar { grid-template-columns: 1fr auto; }
	.bf-bar__track { grid-column: 1 / -1; grid-row: 2; }
	.bf-table thead { display: none; }
	.bf-table tr { display: block; border-bottom: 1px solid var(--bf-outline-soft); padding: 8px 0; }
	.bf-table td { display: block; border: 0; padding: 2px 0; }
}
`;

export const installStyles = (document) => {
	if (!document || document.getElementById('oriso-addon-befragungen-styles')) {
		return;
	}
	const style = document.createElement('style');
	style.id = 'oriso-addon-befragungen-styles';
	style.textContent = CSS;
	document.head.append(style);
};
