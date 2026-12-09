# Vision fixture requirements

The display is an original instrument console, captured at 1280 × 800 CSS pixels and DPR 1. The presentation uses a fixed camera and a frozen simulation clock. Each of the four panels occupies its own unobscured region.

In the initial state, the first panel presents a centered blue indicator, the second has three evenly spaced light marks, the third shows a large, upright directional symbol contained within its panel, and the fourth presents an original VP9 test pattern starting at time zero. The marks are 0.18 scene units wide and 0.9 units high, with centers 0.45 units apart. The display must remain legible on its dark background. The state controls switch the first panel's indicator between its resting and active appearance without moving the camera. The media controls allow the viewer to pause and resume the video. Playback advances at normal speed and displays moving, nonblack content. A paused frame remains visible.

Before playback, the player preview shows a dark poster with a turquoise circular play symbol. After playback has started, pausing retains the decoded frame; the scene panel shows the decoded frame when it is ready.

Applied scene observations report the actual camera, mesh transforms and materials after the frame is rendered. The media observation reports the actual video element. Numeric comparison tolerance is 0.0001 for scene values and 0.05 seconds for media time. The report must not claim readiness while the graphics context is lost or an asset is undecoded.
