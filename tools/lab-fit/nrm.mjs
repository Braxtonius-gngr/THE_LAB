import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import fs from 'fs';
const doc=await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(process.env.WORK+'/fixed.glb');fs.writeFileSync(process.env.WORK+'/normal.png',doc.getRoot().listMaterials()[0].getNormalTexture().getImage());
