// The app is light only (app.config.ts userInterfaceStyle: 'light'), but on Android that setting
// only takes effect through expo-system-ui, which this app does not ship. Without it the
// DayNight AppTheme follows the phone's dark mode: dark window background, light navigation bar
// buttons and dark native pickers. Pin AppCompat's night mode to light when the app starts,
// before any screen is created (the same call expo-system-ui makes). Remove this together with
// switching userInterfaceStyle to 'automatic' if the app ever gets a dark theme.
const { withMainApplication } = require('expo/config-plugins');

const IMPORT_LINE = 'import androidx.appcompat.app.AppCompatDelegate';
const CALL = 'AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_NO)';

/** Adds the light-mode call to a Kotlin MainApplication right after `super.onCreate()`. */
function forceLightNightMode(src) {
  if (src.includes(CALL)) return src;
  let out = src.replace(/^(package [^\n]+\n)/m, `$1\n${IMPORT_LINE}\n`);
  out = out.replace(
    /(override fun onCreate\(\)[^{]*\{\n)([ \t]*)(super\.onCreate\(\)\n)/,
    `$1$2$3$2${CALL}\n`,
  );
  if (!out.includes(IMPORT_LINE) || !out.includes(CALL)) {
    throw new Error(
      'withLightOnlyAndroid: MainApplication.kt no longer has `super.onCreate()` in onCreate; ' +
        'update the plugin so the app stays light in dark mode.',
    );
  }
  return out;
}

function withLightOnlyAndroid(config) {
  return withMainApplication(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') {
      throw new Error('withLightOnlyAndroid: expected a Kotlin MainApplication.');
    }
    cfg.modResults.contents = forceLightNightMode(cfg.modResults.contents);
    return cfg;
  });
}

module.exports = withLightOnlyAndroid;
module.exports.forceLightNightMode = forceLightNightMode;
