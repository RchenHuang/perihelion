import {registerHooks} from 'node:module';
registerHooks({load(url,context,nextLoad){
 const pathname=new URL(url).pathname;
 if(pathname.endsWith('.css'))return{format:'module',source:'export default {};',shortCircuit:true};
 if(pathname.endsWith('.svg'))return{format:'module',source:'export default '+JSON.stringify(url)+';',shortCircuit:true};
 return nextLoad(url,context);
}});
