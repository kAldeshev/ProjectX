const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The Electron shell lives in ./desktop with its own node_modules; keep it out of the app bundle.
const desktopDir = path.resolve(__dirname, 'desktop').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
config.resolver.blockList = [new RegExp(`^${desktopDir}[\\\\/].*`)];

module.exports = config;
