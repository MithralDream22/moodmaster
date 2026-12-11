import { LuGithub } from 'react-icons/lu/index';

import { Item } from '../item';

export function Source() {
  return (
    <Item
      href="https://github.com/MithralDream22/moodmaster"
      icon={<LuGithub />}
      label="Source Code"
    />
  );
}
