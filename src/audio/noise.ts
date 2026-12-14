// Cosmetic randomness is deliberately independent of the match stream.
export function impactNoise(data:Float32Array) {
  for (let i=0;i<data.length;i++) {
    data[i]=(Math.random()*2-1)*Math.exp(-i/(data.length*0.25))
  }
}
