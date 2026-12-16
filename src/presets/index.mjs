// Questionnaires the add-on brings along. On start each one is created and published once; an admin
// can change, close or delete it like any other, and a deleted one does not come back.
import { cleanDefinition } from '../survey.mjs';
import { einstiegsbefragung } from './einstiegsbefragung.mjs';
import { elternfragebogen } from './elternfragebogen.mjs';

export const PRESETS = [einstiegsbefragung, elternfragebogen];

const presetId = (() => {
	let counter = 0;
	return () => `preset${(counter += 1)}`;
})();

/** A preset's definition as the editor would store it; a broken preset is a bug, so it throws. */
export const presetDefinition = (preset) => {
	const { definition, problems } = cleanDefinition(preset.definition, presetId);
	if (problems.length > 0) {
		throw new Error(`preset ${preset.key}: ${problems.join(' ')}`);
	}
	return definition;
};

export const seedPresets = async (store, presets = PRESETS, log = console.log) => {
	for (const preset of presets) {
		const created = await store.seedPreset({ key: preset.key, kind: preset.kind, definition: presetDefinition(preset) });
		if (created) {
			log(`preset ${preset.key} created as ${created.id}`);
		}
	}
};
