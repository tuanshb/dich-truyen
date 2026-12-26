// Đọc cả HTML cũ và các tệp mới theo đúng thứ tự trong trang để kiểm thử từng hàm.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function appSource(path){
  const entry=path?pathToFileURL(path):new URL('../dich-truyen.html',import.meta.url);
  const page=readFileSync(entry,'utf8');
  return page.replace(/<script defer src="(translation\/[a-z-]+\.js)"><\/script>\r?\n?/g,
    (_,file)=>readFileSync(new URL(file,entry),'utf8'));
}
