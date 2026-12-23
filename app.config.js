// Extends app.json. Android release builds block plain http:// by default, so a build pointed at a
// LAN backend could never reach it. Allow it only for those builds; https builds stay locked down.
module.exports = ({ config }) => {
  if (!process.env.EXPO_PUBLIC_API_URL?.startsWith('http://')) return config;
  return {
    ...config,
    plugins: [...config.plugins, ['expo-build-properties', { android: { usesCleartextTraffic: true } }]],
  };
};
