// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "ConidiaComputerUseMacOS",
    platforms: [
        // Keep equal to MACOS_DEPLOYMENT_TARGET, the helper's LSMinimumSystemVersion.
        .macOS("13.4")
    ],
    products: [
        .library(
            name: "ConidiaComputerUseMacOSCore",
            targets: ["ConidiaComputerUseMacOSCore"]
        ),
        .executable(
            name: "conidia-computer-use-macos",
            targets: ["ConidiaComputerUseMacOS"]
        )
    ],
    targets: [
        .target(
            name: "ConidiaComputerUseMacOSCore",
            path: "Sources/ConidiaComputerUseMacOSCore"
        ),
        .executableTarget(
            name: "ConidiaComputerUseMacOS",
            dependencies: ["ConidiaComputerUseMacOSCore"],
            path: "Sources/ConidiaComputerUseMacOS"
        ),
        .testTarget(
            name: "ConidiaComputerUseMacOSTests",
            dependencies: ["ConidiaComputerUseMacOSCore"],
            path: "Tests/ConidiaComputerUseMacOSTests"
        )
    ]
)
