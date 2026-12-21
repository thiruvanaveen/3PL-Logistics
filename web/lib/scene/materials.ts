// @ts-nocheck  (direct port of the prototype's material table)
import * as THREE from 'three';

export type ThemeName = 'light' | 'dark';
export const PAL: any ={
 light:{bg:0xEEF1FB,asphalt:0x838DB8,apron:0xB9C0E0,paint:0xFFFFFF,bay:0xF0B53A,grass:0xDDF3E4,roof:0x2F5BE8,roofDark:0x1B3DB8,wallWhite:0xEEF1F8,wallShade:0xD5DBEA,doorPanel:0xE4E8F3,doorDark:0x1B2036,trunk:0x8A5A3A,treeA:0x3FAE6A,treeB:0x2F8F55,box:0xC98F55,boxTop:0xE2AD74,boxSide:0xAE7442,wood:0x9C6B43,glass:0x2A3558,tire:0x1B2036,hub:0xDCE1F0,container:0x1F8A72,containerDark:0x176B58,forklift:0xF6B31C,orange:0xF0662B,truckWhite:0xFFFFFF,truckShade:0xDCE1F0,pole:0xB9C0DA,rack:0x2F5BE8,blue:0x3558E6,skin:0xE2AD74,carA:0xE5484D,carB:0x2F5BE8,carC:0xF0B53A,carD:0x1F8A72,wrap:0xE8EEFF,hemi:0.95,dir:0.75,dirColor:0xFFFFFF,hemiSky:0xFFFFFF,hemiGround:0xC9CFF3},
 dark:{bg:0x0E1428,asphalt:0x1B2347,apron:0x161D3A,paint:0x3A456E,bay:0xE0A530,grass:0x16342E,roof:0x3E66F0,roofDark:0x1C34A0,wallWhite:0x2A3350,wallShade:0x222A45,doorPanel:0x39436B,doorDark:0x0A0E1C,trunk:0x6B462D,treeA:0x2E8F57,treeB:0x25744A,box:0xB07A47,boxTop:0xC99562,boxSide:0x8F5E36,wood:0x7B5334,glass:0x1A2240,tire:0x0A0E1C,hub:0xB9C0DA,container:0x1A7561,containerDark:0x135A4A,forklift:0xF6B31C,orange:0xF0662B,truckWhite:0xE6EAF6,truckShade:0xB9C0DA,pole:0x3A456E,rack:0x4A6CF0,blue:0x4A6CF0,skin:0xC99562,carA:0xE5484D,carB:0x4A6CF0,carC:0xF0B53A,carD:0x2FD0A0,wrap:0x8FA2FF,hemi:0.6,dir:0.55,dirColor:0xAFC0FF,hemiSky:0x8FA2FF,hemiGround:0x1B2347}
};
export const MATS: Record<string, THREE.MeshLambertMaterial> = {};
let theme: ThemeName = 'light';
export function mk(key: string): THREE.MeshLambertMaterial {
  if (!MATS[key]) MATS[key] = new THREE.MeshLambertMaterial({ color: PAL[theme][key] });
  return MATS[key];
}
/** Recolour every material that has been created so far. */
export function setPalette(t: ThemeName) {
  theme = t;
  Object.keys(MATS).forEach((k) => { if (PAL[t][k] !== undefined) MATS[k].color.setHex(PAL[t][k]); });
}
