DHARON AI - Animation upgrade patch

Files to replace:
  frontend/js/robot.js
  frontend/js/animation.js
  frontend/js/voice.js
  frontend/js/app.js

Backup the existing four files first, then copy these files into the same folders.

What this patch changes:
- Adds expressive mood states: neutral, happy, excited, curious, sad, confused, surprised, empathetic, serious.
- Adds listening state support.
- Adds audio-reactive mouth movement using Web Audio analyser RMS levels from the actual TTS playback.
- Keeps arm gestures procedural and separate from audio-level/lip-sync updates.
- Adds emotion selection for generated assistant responses.
- Preserves the existing robot model URL and Flask API URLs.

Important limitations:
- This improves the existing V4 procedural animation. It does not create facial muscles or new GLB rig bones.
- Eye expression is limited to the existing eye meshes; eyebrow animation is not available unless the GLB contains eyebrow meshes/rig controls.
- Gestures are procedural patterns, not phoneme-level facial animation.
- Existing UI files (index.html/style.css) are intentionally not changed in this animation-only patch.

Run your Flask backend as usual and test the Read Aloud button. Browser microphone/audio permissions and local playback are required.
