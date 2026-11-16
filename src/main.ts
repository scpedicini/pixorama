import './styles/base.css';

/**
 * Router: the root URL shows the scene picker; `?scene=<id>` (or a bare
 * `?t=…`, for old links) plays a scene full-screen. Each half is loaded on
 * demand so the picker doesn't pull in PixiJS and the player doesn't pull in
 * the catalogue.
 */
const params = new URLSearchParams(location.search);

if (params.has('scene') || params.has('t')) void import('./player').then((m) => m.runPlayer(params));
else void import('./picker/picker').then((m) => m.runPicker());
