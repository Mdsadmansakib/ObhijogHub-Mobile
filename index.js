// Android can start the app without any screen to check for news. Expo Router loads its files only
// when it draws a screen, so the background task has to be loaded here.
import './src/notifications/task';
import 'expo-router/entry';
