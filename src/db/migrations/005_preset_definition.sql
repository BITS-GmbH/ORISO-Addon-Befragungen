-- The definition a preset was last created or updated with, so a newer file of the add-on can
-- update a preset that no admin has changed since. NULL for presets seeded before: then revision 1.
ALTER TABLE presets ADD COLUMN definition LONGTEXT NULL;
