// @ts-nocheck  (direct port of the prototype's material table)
import * as THREE from 'three';

export type ThemeName = 'light' | 'dark';
export const PAL: any ={
 light:{bg:0xF8F0E6,asphalt:0x9A8F86,apron:0xD8CDC2,paint:0xFFFFFF,bay:0xF0B53A,grass:0xDDF3E4,roof:0xF07A1A,roofDark:0xC25A0A,wallWhite:0xF6F1EB,wallShade:0xE2D8CD,doorPanel:0xEEE6DC,doorDark:0x1B2036,trunk:0x8A5A3A,treeA:0x3FAE6A,treeB:0x2F8F55,box:0xC98F55,boxTop:0xE2AD74,boxSide:0xAE7442,wood:0x9C6B43,glass:0x3A2E26,tire:0x1B2036,hub:0xDCE1F0,container:0x1F8A72,containerDark:0x176B58,forklift:0xF6B31C,orange:0xF0662B,truckWhite:0xFFFFFF,truckShade:0xDCE1F0,pole:0xCFC3B6,rack:0xF07A1A,blue:0xE86A10,skin:0xE2AD74,carA:0xE5484D,carB:0x2F5BE8,carC:0xF0B53A,carD:0x1F8A72,wrap:0xFFEFE0,bgBlock:0xE6DACD,bgBlockDark:0xD3C4B4,hemi:0.95,dir:0.75,dirColor:0xFFFFFF,hemiSky:0xFFFFFF,hemiGround:0xF0DCC8},
 dark:{bg:0x1A130D,asphalt:0x2E241B,apron:0x241C15,paint:0x5A4838,bay:0xE0A530,grass:0x16342E,roof:0xF07A1A,roofDark:0xA84C08,wallWhite:0x3A2E24,wallShade:0x2F251D,doorPanel:0x4A3B2E,doorDark:0x0A0E1C,trunk:0x6B462D,treeA:0x2E8F57,treeB:0x25744A,box:0xB07A47,boxTop:0xC99562,boxSide:0x8F5E36,wood:0x7B5334,glass:0x2A2018,tire:0x0A0E1C,hub:0xB9C0DA,container:0x1A7561,containerDark:0x135A4A,forklift:0xF6B31C,orange:0xF0662B,truckWhite:0xE6EAF6,truckShade:0xB9C0DA,pole:0x5A4838,rack:0xF07A1A,blue:0xF07A1A,skin:0xC99562,carA:0xE5484D,carB:0x4A6CF0,carC:0xF0B53A,carD:0x2FD0A0,wrap:0xFFB27A,bgBlock:0x2E241B,bgBlockDark:0x3A2E24,hemi:0.6,dir:0.55,dirColor:0xFFD9B8,hemiSky:0xFFC79A,hemiGround:0x2E241B}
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
