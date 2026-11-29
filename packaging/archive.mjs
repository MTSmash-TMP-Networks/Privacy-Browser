import { createPackage, getRawHeader } from '@electron/asar';
import {createHash} from 'node:crypto';
const [, , source, archive]=process.argv;
await createPackage(source,archive);
console.log(createHash('sha256').update(getRawHeader(archive).headerString).digest('hex'));
