import './privacy.css';
import { applyTheme, getUserThemePref, onThemeChange } from './theme';
import { brandMarkSvg } from './ui/brandMark';

applyTheme(getUserThemePref());
onThemeChange(() => applyTheme(getUserThemePref()));
document.querySelector('.privacy-brand')!.insertAdjacentHTML('afterbegin', brandMarkSvg());
