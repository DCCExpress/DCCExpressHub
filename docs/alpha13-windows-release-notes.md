# DCCExpressHub 0.1.0-alpha.13 for Windows

This prerelease collects the Windows Hub changes since Alpha.10. Back up your layout and locomotive configuration before upgrading.

## Running trains

- Movement now updates block ownership and locomotive orientation together when arrival is confirmed. Arrival previews show the expected orientation and direction.
- The layout editor supports single-drive double turnouts. Route highlighting follows the active connection.
- SwitchMan distinguishes unknown turnout feedback from a confirmed state.

## Experimental precision braking

Use an isolated, supervised test track with occupancy detection. The trial sends speed commands directly and does not reserve a route. Keep emergency stop available.

Measure from the destination block entrance to the leading end of the train. Compare both directions and the live error preview before approving the profile. The estimated deceleration includes the front position at first detection. The trial calculates the delay from measured positions without a fixed five-second cap.

Starting a new trial clears the previous training samples. Approved profiles are not applied to normal automatic movements in this version.

## Layout activities and interface

- City Economy adds freight orders, shared loading and unloading tracks, external trade, persistent inventories and player scoring.
- Try the shunting puzzle and illustrated help. The locomotive editor includes expanded Hungarian, German and English translations.
