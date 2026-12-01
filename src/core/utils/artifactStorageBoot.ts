// Imported first by src/index.jsx. A module's code runs before the code of the file that imports it, so the
// replacement has to live in its own module to be in place before the other imports read storage as they load.
import { isArtifactTarget } from './runtimeTarget';
import { ensureStorage } from './storageFallback';

if (isArtifactTarget()) ensureStorage();
