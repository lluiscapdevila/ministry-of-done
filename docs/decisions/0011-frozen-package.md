# 0011 — Build the Node package from the frozen workspace

Accepted locally on 22 December 2026. Updates [0008](0008-p6-local-release.md).

The pinned pnpm 9 deploy command resolves the dependency graph a second time. In the P13 build it warned about three deprecated dependencies and tried to link the workspace compiler into production. The resulting self-link also needed a manual repair.

Stage the two workspace manifests, workspace layout and lockfile in an empty directory. Copy the application files declared by its package manifest. Install the app's production dependencies offline with a frozen lockfile and the virtual store inside the app. A missing store entry or mismatched manifest fails packaging. The workspace install must run first, including in Docker. The isolated package test checks the lockfile, compiler exclusion, links, browser and runtime.

This target runs Node 22 on a server. It excludes optional dependencies, including the compiler and Cloudflare adapter. Express remains a direct dependency. Reassess that choice if a required runtime feature gains an optional native component.

The lockfile refresh stays within Inngest 4.26.1's declared instrumentation range. It removes the deprecated glob dependency through the updated GCP detector. The SDK still requires sdk-trace-base and the detector's fetch stack still pulls in node-domexception. Review both when refreshing dependencies. There are no warning filters or forced replacements.
