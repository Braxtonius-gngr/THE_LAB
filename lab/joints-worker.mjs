// Finds the joints away from the page, so the page stays usable while it looks. See findJoints in character.mjs.
import { findJoints } from './character.mjs';
onmessage = ({ data: { id, template, mesh } }) => {
  try { postMessage({ id, ...findJoints(template, mesh) }); } catch (e) { postMessage({ id, oops: e.message || 'unknown problem' }); }
};
