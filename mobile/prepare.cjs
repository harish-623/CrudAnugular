// Reproducible app preparation. Builds Angular, bundles local assets and syncs Capacitor.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const [profile, platform] = process.argv.slice(2);
if (!['release', 'emulator', 'usb'].includes(profile) ||
    !['android', 'ios'].includes(platform) ||
    (platform === 'ios' && (profile !== 'release' || process.platform !== 'darwin'))) {
  throw new Error('Use a supported Android profile, or the release iOS profile on macOS.');
}
const here = __dirname;
const root = path.resolve(here, '..');
const www = path.join(here, 'www');
const local = profile !== 'release';
const cli = require.resolve('@capacitor/cli/bin/capacitor');
function run(script, args, cwd) {
  execFileSync(process.execPath, [script, ...args], { cwd, stdio: 'inherit' });
}
const configuration = 'production,mobile' + (local ? ',mobile-' + profile : '');
run(path.join(root, 'node_modules/@angular/cli/bin/ng.js'),
  ['build', '--configuration', configuration, '--output-path', www], root);
fs.copyFileSync(require.resolve('bootstrap/dist/css/bootstrap.min.css'), path.join(www, 'bootstrap.min.css'));
fs.copyFileSync(path.join(path.dirname(require.resolve('bootstrap/package.json')), 'LICENSE'), path.join(www, 'bootstrap-LICENSE.txt'));
require('esbuild').buildSync({
  entryPoints: [path.join(here, 'native.ts')], bundle: true, platform: 'browser',
  format: 'iife', minify: true, outfile: path.join(www, 'native.js')
});
fs.writeFileSync(path.join(www, 'mobile-build.json'), JSON.stringify({ profile }));
// No server.url, remote navigation allow-list or mixed content. HTTP is a local debug profile only.
fs.writeFileSync(path.join(here, 'capacitor.config.json'), JSON.stringify({
  appId: 'info.vyropool.app',
  appName: 'VyroPool',
  webDir: 'www',
  server: { hostname: 'localhost', androidScheme: local ? 'http' : 'https', cleartext: local },
  android: { allowMixedContent: false },
}, null, 2) + '\n');

const nativeDir = path.join(here, platform);
if (!fs.existsSync(nativeDir)) run(cli, ['add', platform], here);
if (platform === 'android') {
  const androidApp = path.join(nativeDir, 'app');
  const manifest = path.join(androidApp, 'src/main/AndroidManifest.xml');
  let xml = fs.readFileSync(manifest, 'utf8');
  for (const permission of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION']) {
    if (!xml.includes('android.permission.' + permission)) {
      xml = xml.replace('</manifest>', '    <uses-permission android:name="android.permission.' + permission + '" />\n</manifest>');
    }
  }
  fs.writeFileSync(manifest, xml);
  // Android 9+ blocks cleartext by default. Only debug variants permit localhost testing.
  const debugManifest = path.join(androidApp, 'src/debug/AndroidManifest.xml');
  fs.mkdirSync(path.dirname(debugManifest), { recursive: true });
  if (!fs.existsSync(debugManifest)) {
    fs.writeFileSync(debugManifest, '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n  <application android:usesCleartextTraffic="true" />\n</manifest>\n');
  } else if (local && !fs.readFileSync(debugManifest, 'utf8').includes('android:usesCleartextTraffic="true"')) {
    throw new Error('Existing debug manifest must explicitly allow cleartext for local testing. Release manifest must not.');
  }
  // Prevent accidentally signing emulator/USB assets as a release.
  const gradleFile = path.join(androidApp, 'build.gradle');
  const marker = '// VyroPool release-profile guard';
  if (!fs.readFileSync(gradleFile, 'utf8').includes(marker)) {
    fs.appendFileSync(gradleFile, `\n${marker}
tasks.matching { it.name == 'preReleaseBuild' }.configureEach {
    doFirst {
        def marker = file('src/main/assets/public/mobile-build.json')
        if (!marker.exists() || new groovy.json.JsonSlurper().parse(marker).profile != 'release') {
            throw new GradleException('Run npm run android:release before building a release.')
        }
    }
}
`);
  }
} else {
  const plist = path.join(nativeDir, 'App/App/Info.plist');
  let xml = fs.readFileSync(plist, 'utf8');
  for (const key of ['NSLocationWhenInUseUsageDescription', 'NSLocationAlwaysAndWhenInUseUsageDescription']) {
    if (!xml.includes('<key>' + key + '</key>')) {
      xml = xml.replace('<dict>', '<dict>\n\t<key>' + key + '</key>\n\t<string>VyroPool uses your location only when you request an SOS alert.</string>');
    }
  }
  fs.writeFileSync(plist, xml);
}
run(cli, ['sync', platform], here);
console.log('Prepared ' + platform + ' (' + profile + '). Open it with npm run ' + platform + ':open.');
