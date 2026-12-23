// Long studio lights reflected in the polished variants. Coordinates
// are directions in the same HDR environment as the ordinary softboxes.
export function stripLights(x,y,z) {
  if (z<=0) return 0
  const strip = (slope,offset,width) =>
    Math.exp(-(((x+slope*y-offset*z)/width)**2))
  return z*z*(2.1*strip(.48,.078,.045) + .75*strip(-.32,-.165,.028)
    + 2.4*strip(.28,-.53,.079) + 1.8*strip(-.2,.35,.049)
    + 3.2*strip(-.36,1.08,.068))
}
