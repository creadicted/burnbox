# Machine

Click the machine chip in the top bar.

![Machine sheet](/screenshots/09-machine.png)

- **Laser**: pick the serial port (or the simulator), set 10 W or 20 W, a name and the *frame laser power*.
- **Controller checks**: shows the bed size, max power `$30`, laser mode `$32` and homing `$22`. Wrong values get a one-click **Fix**.
- **Camera**: USB device or network URL, shown under the job with the `C` key. A wide-angle camera bends the picture, so calibrate it: lay the calibration mat on the bed, open Device settings, Camera, press Calibrate camera, click the four corner dots, press Find all dots and Save calibration. It is stored as a named profile in your configuration and survives updates; open Calibration profiles to switch between profiles, save a new one next to the old ones, or edit one. Home the laser first if you want to use the laser to check or place the mat. If the picture and the laser disagree, jog the head over a dot, select that dot in the Dots tab and press It is under the laser. The chip next to Fit bed switches the camera between the calibrated and the raw picture. The picture is then straightened to the real 300 x 210 mm bed.
- **Device settings** and **Preferences** open the Settings sheet.
