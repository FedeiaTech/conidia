// Imported first by conidiad's entries (esbuild runs it first); the built Electron main and daemon drop
// the same keys from their banner (config/build-plugins/inherited-conidia-identity-banner.ts).
import { dropInheritedConidiaIdentityEnv } from './inherited-conidia-identity-env'

dropInheritedConidiaIdentityEnv()
