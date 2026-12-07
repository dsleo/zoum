/**
 * Capacitor configuration for wrapping the mobile-first web bundle into
 * native iOS (CoreML/ARKit-extensible) and Android shells once Xcode / Android SDK are available.
 */
const config = {
  appId: "org.mechanismatlas.mobile",
  appName: "Mechanism Atlas",
  webDir: "dist",
  server: {
    androidScheme: "https",
    iosScheme: "https"
  },
  ios: {
    contentInset: "automatic"
  }
};

export default config;
