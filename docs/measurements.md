# Measurements and groups

After an import, Lightbox measures every photo on this computer, one at a time, while nothing is being imported. It reads the JPEG at 1024 pixels on the long side and never the RAW. Libraries measured by an older version are measured again.

- Faces: found with [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet), a 230 KB model that ships with Lightbox. Each face keeps its box, its five landmarks and its own sharpness. Five landmarks place the eyes but cannot tell open from closed, so Lightbox does not say whether eyes are closed.
- Sharpness: the variance of the Laplacian of the luminance on the largest face, else around the focus point when the camera records one (Fujifilm `FocusPixel`), else over the whole frame.
- Shake: how much stronger edges are across one direction than along it. Shake smears edges in one direction; missed focus softens them in all.
- Noise: estimated in the flattest half of the frame, so that a noisy frame does not pass for a sharp one.
- Clipping: the share of pixels with a channel at 250 or above, and of pixels with all channels at 5 or below.

## Groups

Consecutive photos taken at most 3 seconds apart whose [difference hashes](https://www.hackerfactor.com/blog/index.php?/archives/529-Kind-of-Like-That.html) differ in at most 12 of 64 bits form a group: a burst, or a few tries at the same picture.

In each group Lightbox suggests one photo, scored against the others: detail beyond what noise explains, a penalty for shake, for clipping above 2% and for more noise than is usual in the group. This is the auto-pick, and the group's caption says what decided it, such as "Auto-pick: sharpest face". When the best two score within 0.1 of each other, the caption says the frames are hard to tell apart. A suggestion never rates a photo.

## AI picks

With a model set up in Model settings, Activity offers AI picks for the groups hard to tell apart, and only those. Each group sends one picture of its best four frames side by side with their measurements, and the model answers with a frame and a reason. That answer replaces the auto-pick. A hosted model asks first how many groups to send; a model on this computer does not.
