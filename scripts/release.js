// Releasing a new APK version to https://github.com/kAldeshev/ProjectX, where the app looks
// for updates (see src/utils/updates.ts).
//
//   node scripts/release.js 1.2.0 "Что нового"   — sets the version in app.json and
//        android/app/build.gradle (versionCode + 1) and writes release-notes/<version>.md.
//
// Then either
//   • on GitHub (usual way): commit, tag v<version> and push the tag — the workflow
//     .github/workflows/release.yml builds, signs and publishes the APK; or
//   • locally: cd android && gradlew assembleRelease, then node scripts/release.js publish.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = 'kAldeshev/ProjectX';
const root = path.join(__dirname, '..');
const appPath = path.join(root, 'app.json');
const notesFor = version => path.join(root, 'release-notes', `${version}.md`);
// On Windows the APK is built in a short-path copy of the project (C:\mm): the project path
// is too long for the C++ build. Use that copy's APK when there is one.
const apkIn = dir => path.join(dir, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const apkBuilt = [process.env.BUILD_DIR, 'C:/mm', root].filter(Boolean).map(apkIn).find(f => fs.existsSync(f)) ?? apkIn(root);

function gh() {
  const candidates = ['C:\\Program Files\\GitHub CLI\\gh.exe', 'gh'];
  return candidates.find(c => c === 'gh' || fs.existsSync(c));
}

function prepare(version, notes) {
  const app = JSON.parse(fs.readFileSync(appPath, 'utf8'));
  app.expo.version = version;
  fs.writeFileSync(appPath, JSON.stringify(app, null, 2) + '\n');

  const gradlePath = path.join(root, 'android', 'app', 'build.gradle');
  let gradle = fs.readFileSync(gradlePath, 'utf8');
  const code = Number(/versionCode (\d+)/.exec(gradle)[1]) + 1;
  gradle = gradle.replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]*"/, `versionName "${version}"`);
  fs.writeFileSync(gradlePath, gradle);

  fs.mkdirSync(path.dirname(notesFor(version)), { recursive: true });
  fs.writeFileSync(notesFor(version), notes.trim() + '\n');
  console.log(`Version ${version} (code ${code}). Notes: release-notes/${version}.md\n` +
    `Next: commit, then git tag v${version} && git push origin main v${version}`);
}

function publish() {
  const version = JSON.parse(fs.readFileSync(appPath, 'utf8')).expo.version;
  if (!fs.existsSync(apkBuilt)) {
    console.error(`No APK at ${apkBuilt}. Build it first: cd android && gradlew assembleRelease`);
    process.exit(1);
  }
  // A release signed with the shared debug key could not be updated later: refuse it.
  const props = path.join(require('os').homedir(), '.gradle', 'gradle.properties');
  if (!fs.existsSync(props) || !/^PROJECTX_STORE_FILE=/m.test(fs.readFileSync(props, 'utf8'))) {
    console.error(`The release key is not set up in ${props}; the APK is signed with the debug key. Not publishing.`);
    process.exit(1);
  }
  const apk = path.join(root, 'dist', `ProjectX-${version}.apk`);
  fs.mkdirSync(path.dirname(apk), { recursive: true });
  fs.copyFileSync(apkBuilt, apk);
  // The APK must be the version being released (built after `release.js <version>`).
  const meta = path.join(path.dirname(apkBuilt), 'output-metadata.json');
  if (fs.existsSync(meta)) {
    const built = JSON.parse(fs.readFileSync(meta, 'utf8')).elements?.[0]?.versionName;
    if (built && built !== version) {
      console.error(`The APK at ${apkBuilt} is version ${built}, not ${version}. Rebuild it.`);
      process.exit(1);
    }
  }
  const notes = fs.existsSync(notesFor(version)) ? fs.readFileSync(notesFor(version), 'utf8') : '';
  execFileSync(gh(), [
    'release', 'create', `v${version}`, apk,
    '--repo', REPO, '--title', `ProjectX ${version}`, '--notes', notes || 'Исправления и улучшения.',
  ], { stdio: 'inherit' });
  console.log(`Published v${version}: https://github.com/${REPO}/releases/tag/v${version}`);
}

const [cmd, notes = ''] = process.argv.slice(2);
if (cmd === 'publish') publish();
else if (/^\d+\.\d+\.\d+$/.test(cmd ?? '')) prepare(cmd, notes);
else {
  console.error('Usage:\n  node scripts/release.js <x.y.z> "release notes"\n  node scripts/release.js publish');
  process.exit(1);
}
