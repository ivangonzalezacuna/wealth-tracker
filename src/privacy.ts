import './privacy.css';
import { applyTheme, getUserThemePref, onThemeChange } from './theme';
import { brandMarkSvg } from './ui/brandMark';

const showTheme = () => applyTheme(getUserThemePref());
showTheme();
// WebKit can run this before the stylesheet applies, which leaves the status bar black.
addEventListener('load', showTheme);
onThemeChange(showTheme);
document.querySelector('.privacy-brand')!.insertAdjacentHTML('afterbegin', brandMarkSvg());
