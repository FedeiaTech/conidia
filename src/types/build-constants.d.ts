// Release builds substitute the identity; contributor builds use null.
declare const CONIDIA_BUILD_IDENTITY: 'stable' | 'rc' | null

// Full commit the build was made from (`git rev-parse HEAD`); official skill installs pin to it.
declare const CONIDIA_BUILD_COMMIT: string
