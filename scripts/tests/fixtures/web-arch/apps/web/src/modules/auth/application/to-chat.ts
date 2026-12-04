// VIOLATION (F2): Auth depends on no other module — the others read the session through ports the
// composition root builds (e.g. the Feed's ViewerPort), never the other way round.
export { chat } from '../../chat/index';
