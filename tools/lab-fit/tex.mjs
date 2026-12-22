import { NodeIO, ImageUtils } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import fs from 'fs';
const img=f=>fs.readFileSync(f);const mime=t=>t.setMimeType(ImageUtils.getMimeType(t.getImage())||'image/png');   // label by the bytes, not always PNG
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);const doc=await io.read(process.env.WORK+'/shape.glb');const m=doc.getRoot().listMaterials()[0];
m.getBaseColorTexture().setImage(img(process.env.WORK+'/base_new.png'));
m.getNormalTexture().setImage(img(process.env.WORK+'/normal_new.png'));
if(m.getMetallicRoughnessTexture())m.getMetallicRoughnessTexture().setImage(img(process.env.WORK+'/mr_new.png'));   // some bodies have factors only
;[m.getBaseColorTexture(),m.getNormalTexture(),m.getMetallicRoughnessTexture()].filter(Boolean).forEach(mime);
await io.write(process.env.WORK+'/nude.glb',doc);
