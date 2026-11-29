import './editor/theme/theme.css';
import './index.css';
import { mountVoxlWorkbench } from './app/VoxlWorkbench';
import { bootPlayableHashIfPresent } from './editor/exporter';
import { mountThemeShowcase } from './editor/theme';

const root = document.getElementById('root');
if (root) {
  const params = new URLSearchParams(window.location.search);
  if (params.get('showcase') === 'theme') {
    mountThemeShowcase(root);
  } else if (!bootPlayableHashIfPresent(root)) {
    mountVoxlWorkbench(root);
  }
}
