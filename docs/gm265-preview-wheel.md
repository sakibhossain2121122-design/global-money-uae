# GM265 preview wheel contract

- Existing GET /v1/rewards adds spin_wheel_version (1), spin_max_points, and eight spin_segments in clockwise order from the top boundary.
- Render the actual eight numeric labels exactly as returned. With Maximum Spin Points set to 50, the labels are 5, 10, 15, 20, 5, 25, 10, 50. Other limits scale the labels and retain eight sectors; advertised and awarded points never exceed the saved maximum.
- After the customer presses Free Spin, POST /v1/rewards/wheel-spin with JSON {"spin_wheel_version":1,"spin_max_points":50} (use the most recent GET response, not a hardcoded maximum).
- The server chooses the winning sector uniformly and returns wheel_index (zero-based), points, spin_segments and the existing points event fields. Animate to that sector's center under a fixed top pointer; show awarded points only after success. Do not compute or award points locally. Disable repeat taps during the request and animation; do not automatically retry a claim after a network failure. Refresh account reward state/history on an uncertain result.
- 409 settings changed: refresh the wheel before allowing another claim. The existing daily limit applies to both endpoints together.
- Legacy /v1/rewards/spin remains unchanged for installed V9 apps. The new route uses the same restricted staging customer, maintenance, authorization, transaction and daily-limit guards; all points have no cash value.
- No database migration is needed. Do not deploy or raise the admin maximum until the matching Android source and device flow have been verified.

## Daily availability
GET /v1/rewards also returns spin_used_today, spin_remaining_today, spin_limit_reached, spin_reset_at (timestamp for the next Dubai midnight), and spin_reset_timezone (Asia/Dubai). Count all legacy and numbered spin awards for this customer and Dubai reward day. Show the daily limit and remaining count; disable claims at zero. When a request conflicts (including stale settings or a concurrent spin), refresh these fields without retrying the claim. The server still enforces the limit transactionally. These fields are additive and do not require a migration.
