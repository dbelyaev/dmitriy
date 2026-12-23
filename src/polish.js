// Long studio lights reflected in the polished variants. Coordinates
// are directions in the same HDR environment as the ordinary softboxes.
export function stripLights(x,y,z) {
  if (z<=0) return 0
  const strip = (slope,offset,width) =>
    Math.exp(-(((x+slope*y-offset*z)/width)**2))
  // Broad and dim on purpose: narrow strips make flat panels blink while turning.
  return z*z*(.74*strip(.48,.078,.16) + .26*strip(-.32,-.165,.1)
    + .84*strip(.28,-.53,.28) + .63*strip(-.2,.35,.17)
    + 1.12*strip(-.36,1.08,.24))
}
