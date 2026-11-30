// All of three's core as one object, for the few places that hand "all of three" on as a value before a backend has loaded (the
// transition SDK's THREE, a package's init context, the mockup frame pass).
//
// In the app's build, 'three' is three.core.js for this file as for every other file of the app (vite.config.js, the
// greenlight-three-core plugin): the same classes without the WebGL renderer and its shader library, which threeClassic.js loads
// when the WebGL engine is in use. In the dev server and in a Node test it is the whole WebGL build, which only costs size.
import * as THREE_CORE from 'three';

export { THREE_CORE };
