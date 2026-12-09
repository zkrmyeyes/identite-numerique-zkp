// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Conversion timestamp Unix -> entier YYYYMMDD (UTC).
/// @dev Algorithme "civil_from_days" de Howard Hinnant. Les divisions entières avant
///      multiplication sont voulues (arithmétique calendaire) ; validé par test contre JavaScript.
library DateLib {
    function ymd(uint256 timestamp) internal pure returns (uint256) {
        int256 z = int256(timestamp / 1 days) + 719468;
        int256 era = z / 146097;
        int256 doe = z - era * 146097;
        int256 yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        int256 y = yoe + era * 400;
        int256 doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        int256 mp = (5 * doy + 2) / 153;
        int256 d = doy - (153 * mp + 2) / 5 + 1;
        int256 m = mp < 10 ? mp + 3 : mp - 9;
        if (m <= 2) y += 1;
        return uint256(y) * 10000 + uint256(m) * 100 + uint256(d);
    }
}
