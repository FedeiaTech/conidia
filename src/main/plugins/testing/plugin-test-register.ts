/** `node --import conidia-test-register.mjs`: installs the plugin test hooks shipped beside it. */
import { register } from 'node:module'

register('./conidia-test-hooks.mjs', import.meta.url)
