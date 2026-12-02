import './editor/theme/theme.css';
import './index.css';
import { mountVoxlWorkbench } from './app/VoxlWorkbench';
import { installFoolproofHoverPanels } from './app/HoverPanelController';
import { bootPlayableHashIfPresent } from './editor/exporter';
import { mountThemeShowcase } from './editor/theme';

installFoolproofHoverPanels();

const root = document.getElementById('root');
if (root) {
  const params = new URLSearchParams(window.location.search);
  if (params.get('showcase') === 'theme') {
    mountThemeShowcase(root);
  } else if (!bootPlayableHashIfPresent(root)) {
    mountVoxlWorkbench(root);
  }
}
