// The page's entry point. Inside the Android app (window.MyoshuNative is there) it hosts the core
// for the native UI and draws only the board. In a desktop browser, for development, it loads the
// dev renderer instead: plain HTML pages over the same core.
import { startNativeHost } from './native/host.ts';
import './native/host.css';

const root = document.querySelector<HTMLElement>('#root');
if (!root) {
  throw new Error('index.html needs a #root element.');
}
const container = root;

if (window.MyoshuNative) {
  document.documentElement.dataset.host = 'native';
  const records = window.MyoshuRecords;
  if (!records) {
    throw new Error('The app gives the page window.MyoshuRecords alongside window.MyoshuNative.');
  }
  startNativeHost(window.MyoshuNative, records, container);
} else {
  const { startDevApp } = await import('./dev/app.ts');
  startDevApp(container);
}
