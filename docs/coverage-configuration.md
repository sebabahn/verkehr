# Coverage Configuration

## Overview
The coverage area determines which geographic region the dashboard monitors for traffic alerts.

## Default Coverage
The default coverage polygon covers Southwest Germany (8.0-11.0 longitude, 49.0-51.0 latitude).

## Custom Coverage
Users can configure a custom coverage area by entering WKT polygon coordinates in the settings dialog.

## Storage
Coverage settings are stored in localStorage under the key `coverageSettings`.

## Code Examples

### Reading coverage settings
```javascript
import { getCoverageSettings } from './coverage-settings.js';

const settings = getCoverageSettings();
console.log(settings.polygon); // WKT polygon string
```

### Saving coverage settings
```javascript
import { saveCoverageSettings } from './coverage-settings.js';

saveCoverageSettings({
  polygon: "POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))"
});
```

### Resetting to default
```javascript
import { resetCoverageSettings } from './coverage-settings.js';

resetCoverageSettings();
```
