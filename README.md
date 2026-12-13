# Fingertip Balance

Guide a glass orb to the flag with a platform stretched between your index fingers. Keep the orb and the full platform clear of spikes. The Daily course resets at midnight Eastern time and gives you three attempts. Practice is unlimited.

Play with a camera, keyboard or touchscreen. Camera frames are processed in the browser. Daily progress and settings are stored in the browser.

## Run locally

```sh
python3 -m http.server 8000 --directory dist
```

Open http://localhost:8000. Camera tracking needs camera permission and an internet connection to load the MediaPipe model.
