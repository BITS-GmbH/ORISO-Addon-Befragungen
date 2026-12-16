// Befragungen for ORISO (contract oriso-addon/v1), after section 3.6 of delphi's tender (Los 6).
// No build step: React and the web kit come from the host on globalThis.__ORISO_ADDON_SHARED__, the
// questionnaire model from the server's module survey.mjs.
import { h, kit, reactDomClient, useMemo } from './common.js';
import { installStyles } from './styles.js';
import { ParticipantView } from './participant.js';
import { CaseView } from './case.js';
import { AdminView } from './admin.js';

const roots = new Map();

function Befragungen(props) {
	const style = useMemo(() => ({ ...(props.theme ?? {}) }), [props.theme]);
	let view;
	const admin = props.slot === 'admin.page' || props.slot === 'admin.navigation';
	if (admin) {
		view = h(AdminView, props);
	} else if (props.slot === 'consultant.session' || props.slot === 'consultant.asker-profile') {
		view = h(CaseView, { key: props.sessionId ?? props.askerId, ...props });
	} else {
		view = h(ParticipantView, props);
	}
	const content = h('div', { className: admin ? 'bf' : 'bf bf--narrow', style }, view);
	return kit ? h(kit.Provider, null, content) : content;
}

export async function mount(props) {
	installStyles(props.domElement.ownerDocument);
	const root = reactDomClient.createRoot(props.domElement);
	roots.set(props.domElement, root);
	root.render(h(Befragungen, props));
}

export async function update(props) {
	roots.get(props.domElement)?.render(h(Befragungen, props));
}

export async function unmount(props) {
	roots.get(props.domElement)?.unmount();
	roots.delete(props.domElement);
}
