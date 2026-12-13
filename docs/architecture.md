# Workshop decisions and handoff

## Runtime

Use Vite, strict TypeScript, Three.js and DOM controls. A static build keeps all rendering, data, audio and editing local. [WebKit ships WebGPU](https://webkit.org/blog/17333/) on recent systems. [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer) has a mature WebGL 2 material, postprocessing and shader pipeline that also runs on older devices. Choose that path for a single tested renderer. Revisit [WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer) after measuring the benefit against mobile and shader compatibility. Test both Playwright WebKit and native Safari.

## Shared contract

Use original fictional locomotives on metre gauge at a conceptual 1∶87 table scale. The runtime works in prototype metres with +Y up, +X toward the locomotive nose, +Z toward its right. Track coordinates are at the top of the rail. Stock origins are on track level midway between bogies. Keep standard clear space of 2.2 m each side and 5.6 m above. Pantograph contact wire at 5 m. Keep dimensions in `src/rail/types.ts`.

Both existing and built layouts use plain data. Nodes connect cubic and straight tracks. An intersection of curves at grade only connects if represented by a junction. Train state is a signed speed and oriented arc length. Evaluate wheelsets and vehicles along their path. Keep deterministic graph, simulation and editor operations independent from WebGL. Separate transient GPU state, controls and audio from the serializable world. Repeated objects should share materials and draw calls. Budget the static build at 28 MiB total, 6 MiB per file, 480 KiB gzip of JavaScript.

## Milestones

- **First crossing** · #1 through #5. Graphics checks, rail graph, detailed Blender electric and coach, sculpted gorge and arches, a complete ride. Review captures before expanding.
- **The workshop** · #6 through #9. Reversible construction, local persistence, working village, contrasting second line, consists, audio, atmosphere.
- **Private release** · #10 and #11. Independent tests, visual critique, stabilization, release artifacts and cleanup. Keep unresolved device evidence explicit.

The [project](https://github.com/users/christopherrbrown3/projects/4) lists active work. Start a handoff with `git fetch origin`, `git worktree list`, `orca worktree list --repo "path:$PWD"` in the primary checkout, `gh pr list` and `gh run list --limit 5`. Check the SHA on each result. The Git remote for this checkout is **christopherrbrown3/trestle-railway**. The original public starter has only its README and must never receive these changes. Use explicit private repository URLs if an external UI remembers the old name.

## Production roles

The producer owns integration, the renderer, landscape, cameras and interface. The rail specialist owns graph traversal and dynamics. The rolling stock artist owns Blender train assets and their runtime adapter. Scenery and construction specialists join for the next stage. Independent reviewers test actual builds. Record the head, checks, owner and remaining risks in each PR.

The local Blender MCP listener was unavailable and its add-on reported a protocol mismatch. Use the installed Blender in isolated background mode with a factory scene. The configured local OpenCode model was unreachable at kickoff. No account or global settings need changing.
