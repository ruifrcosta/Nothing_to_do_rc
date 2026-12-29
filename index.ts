import { registerRootComponent } from 'expo';
import { AppRegistry } from 'react-native';
import { TASK_COMPONENT } from '@nothing/core/appTasks';

import App, { TaskApp } from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);

// Apps do NOTHING nas suas tarefas próprias do Android (AppTaskActivity, docs/APPS-REAIS.md): o mesmo JavaScript,
// uma superfície por app. Numa app autónoma não há tarefas e este registo fica sem uso.
AppRegistry.registerComponent(TASK_COMPONENT, () => TaskApp);
