// Junta todo (código, modelos, sonidos, letras) en un solo archivo: dist/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// --test: versión con ganchos para pruebas. --claude: para la página de Claude, que
// no puede conectarse a otros servidores; ahí el modo online enlaza a la web.
const test = process.argv.includes( '--test' ), claude = process.argv.includes( '--claude' );
const webReady = ! process.argv.includes( '--sin-online' ); // oculta el botón mientras la web no exista
// Para añadir la web a la pantalla de inicio del teléfono; los archivos están en docs/.
const APP = `<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Mini Carrera">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
`;
const VERSION = JSON.parse( readFileSync( 'package.json', 'utf8' ) ).version;
const WEB_URL = 'https://gonzalovalero6.github.io/KenneysRace/';
const BROKERS = process.env.BROKERS?.split( ',' ) ?? [ 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt' ];
const worklet = readFileSync( 'src/EngineWorklet.js', 'utf8' ).replace( /^export /gm, '' );

const out = await build( {
	entryPoints: [ 'src/main.js' ], bundle: true, format: 'esm', target: 'es2022', minify: true, write: false,
	loader: { '.glb': 'binary', '.mp3': 'binary', '.png': 'dataurl' },
	define: { VERSION: JSON.stringify( VERSION ), UPDATES: String( ! claude ), TEST: String( test ), ONLINE: String( ! claude ), WEB_READY: String( webReady ), WEB_URL: JSON.stringify( WEB_URL ), BROKERS: JSON.stringify( BROKERS ), global: 'globalThis', ENGINE_WORKLET_SOURCE: JSON.stringify( worklet ) },
} );

const font = ( pkg, file ) => 'data:font/woff2;base64,' + readFileSync( `node_modules/@fontsource/${ pkg }/files/${ file }` ).toString( 'base64' );
const html = readFileSync( 'src/index.html', 'utf8' )
	.replace( '<html lang="es">', ( tag ) => `${ tag }\n<!-- Basado en Starter Kit Racing.\n${ readFileSync( 'LICENSE', 'utf8' ) }-->` )
	.replace( '%FONT_TITLE%', () => font( 'unbounded', 'unbounded-latin-900-normal.woff2' ) )
	.replace( '%FONT_TEXT%', () => font( 'space-grotesk', 'space-grotesk-latin-700-normal.woff2' ) )
	.replaceAll( '%WEB_URL%', WEB_URL )
	.replace( '%APP%', claude ? '' : APP )
	.replace( '/*%SCRIPT%*/', () => out.outputFiles[ 0 ].text.replace( /<\/script/gi, '<\\/script' ) );

mkdirSync( 'dist', { recursive: true } );
const file = test ? 'dist/test.html' : claude ? 'dist/claude.html' : 'dist/index.html';
writeFileSync( file, html );
console.log( file, ( html.length / 1e6 ).toFixed( 2 ) + ' MB' );
