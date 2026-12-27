// Order in which things on the desk are drawn. Solid ones come before the table,
// which then skips the pixels under them. Its reflections cost more than anything
// else here. Fading ones come after it, upper ones first, so that they do not
// show those below them.
export const layer = (slot,opacity) => (opacity===1 ? -10 : 10)-slot
