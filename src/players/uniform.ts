import { CanvasTexture, CylinderGeometry, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3, type Object3D } from 'three'
import type { ProceduralPlayerColors } from './proceduralPlayer'

// UV quarters face the chest and back on a +X-facing rig. Repaint one
// texture per sweater in place so club selection never rebuilds the rig.
export function sweater(root:Object3D,chest:Object3D,number:number,goalie:boolean) {
  const canvas=document.createElement('canvas')
  canvas.width=512
  canvas.height=128
  const ctx=canvas.getContext('2d')!
  const texture=new CanvasTexture(canvas)
  texture.colorSpace=SRGBColorSpace
  const shirt=new Mesh(new CylinderGeometry(0.255,0.206,0.4,20),new MeshStandardMaterial({map:texture,roughness:0.76}))
  shirt.scale.x=0.88
  if(goalie) shirt.scale.z=1.1
  root.updateWorldMatrix(true,true)
  const anchor=chest.getWorldPosition(new Vector3())
  shirt.position.copy(root.worldToLocal(anchor))
  shirt.position.y+=0.04
  root.add(shirt)
  chest.attach(shirt)
  return (name:string,colors:Pick<ProceduralPlayerColors,'jersey'|'accent'>)=>{
    const hex=(c:number)=>'#'+c.toString(16).padStart(6,'0')
    ctx.fillStyle=hex(colors.jersey)
    ctx.fillRect(0,0,512,128)
    ctx.fillStyle=hex(colors.accent)
    ctx.fillRect(0,103,512,9)
    ctx.fillRect(0,116,512,3)
    ctx.beginPath()
    ctx.moveTo(94,24)
    ctx.lineTo(162,24)
    ctx.lineTo(157,74)
    ctx.lineTo(128,94)
    ctx.lineTo(99,74)
    ctx.closePath()
    ctx.fill()
    ctx.textAlign='center'
    ctx.font='italic 900 52px sans-serif'
    ctx.fillStyle=hex(colors.jersey)
    ctx.fillText(name[0]!,128,73)
    ctx.font='900 72px sans-serif'
    ctx.lineWidth=6
    ctx.strokeStyle='#101828'
    ctx.strokeText(String(number),384,88)
    ctx.fillStyle='#ffffff'
    ctx.fillText(String(number),384,88)
    texture.needsUpdate=true
  }
}
