// Autos: las cuatro camionetas del kit, que se pueden repintar, y carrocerías
// propias dibujadas por código. Todas corren igual; solo cambia el aspecto.
import * as THREE from 'three';

export const COLORS = {
	yellow: { name: 'Amarillo', hex: 0xffc02e }, red: { name: 'Rojo', hex: 0xe0402f }, orange: { name: 'Naranja', hex: 0xff7a2a },
	green: { name: 'Verde', hex: 0x35b06f }, mint: { name: 'Menta', hex: 0x9be0cb }, blue: { name: 'Azul', hex: 0x3673e0 },
	purple: { name: 'Morado', hex: 0x8460d8 }, white: { name: 'Blanco', hex: 0xf1f1ee }, black: { name: 'Negro', hex: 0x34363d },
};

export const CHASSIS = {
	retro: { name: 'Retro 500' }, hatch: { name: 'Compacto' }, sport: { name: 'Deportivo 911' }, muscle: { name: 'Cupé clásico' }, van: { name: 'Furgoneta' },
	// hue: tonos de la textura del kit que son carrocería y se repintan
	yellow: { name: 'Pickup', hue: [ 28, 52 ] }, green: { name: 'Aventurera', hue: [ 140, 165 ] }, purple: { name: 'Camioneta', hue: [ 250, 275 ] }, red: { name: 'Granjera', hue: [ 2, 15 ] },
};

const GLASS = 0x3b4557, DARK = 0x24262c, CHROME = 0xc9cde0, LAMP = 0xfff3cf, TAIL = 0xc9281f, AMBER = 0xff9a2e, PLATE = 0xf4f4f0;
const RAD = Math.PI / 180;
const BODY_Y = 0.3; // altura a la que el juego apoya la carrocería

const _c = new THREE.Color();
const material = new THREE.MeshStandardMaterial( { vertexColors: true, roughness: 0.6 } );

// ─── Herramientas de modelado ─────────────────────────────

// Junta piezas de colores en una sola malla.
class Shape {

	constructor( paint ) {

		this.paint = paint;
		this.parts = [];

	}

	add( geometry, color = this.paint, { at = [ 0, 0, 0 ], rotate = [ 0, 0, 0 ], mirror = false } = {} ) {

		const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
		g.rotateX( rotate[ 0 ] ).rotateY( rotate[ 1 ] ).rotateZ( rotate[ 2 ] ).translate( ...at );
		this.parts.push( [ g, color ] );
		if ( mirror ) this.add( geometry, color, { at: [ - at[ 0 ], at[ 1 ], at[ 2 ] ], rotate: [ rotate[ 0 ], - rotate[ 1 ], - rotate[ 2 ] ] } );
		return this;

	}

	box( size, color, options ) { return this.add( new THREE.BoxGeometry( ...size ), color, options ); }

	ball( size, color, options ) { return this.add( new THREE.SphereGeometry( 1, 16, 10 ).scale( ...size ), color, options ); }

	mesh( y = 0 ) {

		const count = this.parts.reduce( ( n, [ g ] ) => n + g.attributes.position.count, 0 );
		const position = new Float32Array( count * 3 ), normal = new Float32Array( count * 3 ), color = new Float32Array( count * 3 );
		let o = 0;

		for ( const [ g, hex ] of this.parts ) {

			position.set( g.attributes.position.array, o );
			normal.set( g.attributes.normal.array, o );
			_c.setHex( hex );
			for ( let i = 0; i < g.attributes.position.count; i ++ ) _c.toArray( color, o + i * 3 );
			o += g.attributes.position.array.length;

		}

		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute( 'position', new THREE.BufferAttribute( position, 3 ) );
		geometry.setAttribute( 'normal', new THREE.BufferAttribute( normal, 3 ) );
		geometry.setAttribute( 'color', new THREE.BufferAttribute( color, 3 ) );
		geometry.translate( 0, - y, 0 );
		return new THREE.Mesh( geometry, material );

	}

}

// Superficie lisa que pasa por cortes [ z, abajo, arriba, medio ancho ].
// `square` va de 2 (redondo) a 6 (cajón); `waist` es la altura de la parte más ancha.
class Hull {

	constructor( cuts, square, waist ) {

		Object.assign( this, { cuts, square, waist } );
		this.z0 = cuts[ 0 ][ 0 ];
		this.z1 = cuts[ cuts.length - 1 ][ 0 ];

	}

	cut( z ) {

		const { cuts } = this;
		let i = 0;
		while ( i < cuts.length - 2 && z > cuts[ i + 1 ][ 0 ] ) i ++;
		const a = cuts[ i ], b = cuts[ i + 1 ], p = cuts[ i - 1 ] ?? a, q = cuts[ i + 2 ] ?? b;
		const h = b[ 0 ] - a[ 0 ], t = ( z - a[ 0 ] ) / h;

		return [ 1, 2, 3 ].map( ( k ) => {

			// Hermite sin rebotes: la curva no se pasa de los cortes dados.
			const d = ( b[ k ] - a[ k ] ) / h;
			const slope = ( u, v, w ) => { const l = ( v[ k ] - u[ k ] ) / ( v[ 0 ] - u[ 0 ] || 1 ), r = ( w[ k ] - v[ k ] ) / ( w[ 0 ] - v[ 0 ] || 1 ); return l * r <= 0 ? 0 : 2 * l * r / ( l + r ); };
			const ma = p === a ? d : slope( p, a, b ), mb = q === b ? d : slope( a, b, q );
			const t2 = t * t, t3 = t2 * t;
			return ( 2 * t3 - 3 * t2 + 1 ) * a[ k ] + ( t3 - 2 * t2 + t ) * h * ma + ( 3 * t2 - 2 * t3 ) * b[ k ] + ( t3 - t2 ) * h * mb;

		} );

	}

	// angle en grados: 0 costado izquierdo, 90 techo, 180 costado derecho, 270 piso
	point( z, angle ) {

		const [ low, high, half ] = this.cut( z );
		const c = Math.cos( angle * RAD ), s = Math.sin( angle * RAD ), e = 2 / this.square;
		const mid = low + ( high - low ) * this.waist;
		return new THREE.Vector3( half * Math.sign( c ) * Math.abs( c ) ** e, mid + ( s > 0 ? high - mid : mid - low ) * Math.sign( s ) * Math.abs( s ) ** e, z );

	}

	// Trozo de superficie. z( v ) puede depender del ángulo para inclinar los bordes.
	patch( zFrom, zTo, a0, a1, { lift = 0, nz = 6, na = 8 } = {} ) {

		const positions = [], uvs = [], index = [];
		const f = ( z, v ) => Array.isArray( z ) ? z[ 0 ] + ( z[ 1 ] - z[ 0 ] ) * v : z;

		for ( let i = 0; i <= nz; i ++ ) for ( let j = 0; j <= na; j ++ ) {

			const v = j / na, z = f( zFrom, v ) + ( f( zTo, v ) - f( zFrom, v ) ) * i / nz, a = a0 + ( a1 - a0 ) * v;
			const p = this.point( z, a );

			if ( lift ) {

				const e = 0.004, dz = this.point( Math.min( z + e, this.z1 ), a ).sub( this.point( Math.max( z - e, this.z0 ), a ) );
				const da = this.point( z, a + 1 ).sub( this.point( z, a - 1 ) );
				p.addScaledVector( dz.cross( da ).normalize(), - lift );

			}

			positions.push( ...p );
			uvs.push( 0, 0 );
			if ( i < nz && j < na ) { const k = i * ( na + 1 ) + j, l = k + na + 1; index.push( k, k + 1, l, l, k + 1, l + 1 ); }

		}

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
		g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uvs, 2 ) );
		g.setIndex( index );
		g.computeVertexNormals();
		return g;

	}

	solid() { return this.patch( this.z0, this.z1, 0, 360, { nz: 40, na: 40 } ); }

	cap( z, front ) {

		const [ low, high ] = this.cut( z ), y = low + ( high - low ) * this.waist, positions = [];
		for ( let a = 0; a < 360; a += 9 ) {

			const p = this.point( z, a ), q = this.point( z, a + 9 );
			positions.push( 0, y, z, ...( front ? [ ...p, ...q ] : [ ...q, ...p ] ) );

		}
		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
		g.computeVertexNormals();
		return g;

	}

}

function addHull( shape, hull, color ) {

	shape.add( hull.solid(), color ).add( hull.cap( hull.z0, false ), color ).add( hull.cap( hull.z1, true ), color );

}

// Vidrio simétrico a ambos lados.
function sideGlass( shape, hull, from, to, a0, a1 ) {

	shape.add( hull.patch( from, to, a0, a1, { lift: 0.012 } ), GLASS );
	shape.add( hull.patch( [ from, from ].flat().length === 4 ? [ from[ 1 ], from[ 0 ] ] : from, [ to, to ].flat().length === 4 ? [ to[ 1 ], to[ 0 ] ] : to, 180 - a1, 180 - a0, { lift: 0.012 } ), GLASS );

}

const disc = ( r, depth ) => new THREE.CylinderGeometry( r, r, depth, 20 ).rotateX( Math.PI / 2 ); // mira hacia adelante

function wheel( radius, width, hub ) {

	const s = new Shape( DARK );
	const side = new THREE.CylinderGeometry( radius, radius, width, 22 ).rotateZ( Math.PI / 2 );
	s.add( side, DARK );
	s.add( new THREE.CylinderGeometry( radius * 0.66, radius * 0.66, width + 0.02, 20 ).rotateZ( Math.PI / 2 ), hub );

	for ( let i = 0; i < 5; i ++ ) {

		const a = i / 5 * Math.PI * 2;
		s.box( [ width + 0.03, radius * 0.14, radius * 0.3 ], DARK, { at: [ 0, Math.sin( a ) * radius * 0.4, Math.cos( a ) * radius * 0.4 ], rotate: [ - a, 0, 0 ] } );

	}

	return s.mesh();

}

// ─── Carrocerías ──────────────────────────────────────────
// Medidas en unidades del kit: unas 2,8 de largo. +z es adelante.

const BUILD = {

	// Pequeño, alto y redondo, con techo de lona y faros saltones.
	retro( s ) {

		const cabin = new Hull( [ [ - 1.02, 0.62, 0.7, 0.4 ], [ - 0.86, 0.62, 0.96, 0.48 ], [ - 0.5, 0.62, 1.22, 0.53 ], [ - 0.05, 0.62, 1.28, 0.54 ], [ 0.24, 0.62, 1.2, 0.54 ], [ 0.62, 0.62, 0.78, 0.5 ] ], 2.7, 0 );
		addHull( s, new Hull( [ [ - 1.2, 0.34, 0.5, 0.36 ], [ - 1.13, 0.25, 0.66, 0.52 ], [ - 0.9, 0.2, 0.82, 0.62 ], [ - 0.3, 0.2, 0.86, 0.65 ], [ 0.45, 0.2, 0.84, 0.65 ], [ 0.85, 0.2, 0.78, 0.6 ], [ 1.1, 0.25, 0.65, 0.5 ], [ 1.18, 0.34, 0.5, 0.36 ] ], 2.7, 0.45 ) );
		addHull( s, cabin );
		s.add( cabin.patch( 0.22, 0.6, 32, 148, { lift: 0.012 } ), GLASS );
		s.add( cabin.patch( - 0.92, - 0.64, 48, 132, { lift: 0.012 } ), GLASS );
		sideGlass( s, cabin, - 0.2, [ 0.4, 0.2 ], 13, 48 );
		sideGlass( s, cabin, [ - 0.72, - 0.56 ], - 0.28, 13, 48 );
		s.add( cabin.patch( - 0.46, 0.14, 62, 118, { lift: 0.018 } ), DARK );
		s.add( disc( 0.12, 0.12 ), CHROME, { at: [ 0.4, 0.64, 1.03 ], mirror: true } ).add( disc( 0.095, 0.14 ), LAMP, { at: [ 0.4, 0.64, 1.035 ], mirror: true } );
		s.ball( [ 0.055, 0.04, 0.04 ], AMBER, { at: [ 0.43, 0.46, 1.09 ], mirror: true } );
		s.box( [ 0.36, 0.025, 0.05 ], CHROME, { at: [ 0, 0.55, 1.17 ] } );
		s.box( [ 1.02, 0.07, 0.08 ], CHROME, { at: [ 0, 0.32, 1.16 ] } ).box( [ 1.02, 0.07, 0.08 ], CHROME, { at: [ 0, 0.34, - 1.17 ] } );
		s.box( [ 0.07, 0.15, 0.06 ], TAIL, { at: [ 0.42, 0.55, - 1.1 ], mirror: true } ).box( [ 0.3, 0.1, 0.03 ], PLATE, { at: [ 0, 0.52, - 1.2 ] } );
		return { radius: 0.25, width: 0.17, front: 0.73, back: - 0.7, track: 0.53, hub: CHROME, mirrors: [ 0.6, 0.86, 0.42 ] };

	},

	// Compacto de cinco puertas, de líneas rectas y portón casi vertical.
	hatch( s ) {

		const cabin = new Hull( [ [ - 1.24, 0.7, 0.8, 0.54 ], [ - 1.1, 0.7, 1.07, 0.56 ], [ - 0.85, 0.7, 1.18, 0.56 ], [ - 0.1, 0.7, 1.21, 0.57 ], [ 0.2, 0.7, 1.13, 0.57 ], [ 0.68, 0.7, 0.79, 0.57 ] ], 3.8, 0 );
		addHull( s, new Hull( [ [ - 1.36, 0.32, 0.62, 0.54 ], [ - 1.31, 0.23, 0.78, 0.63 ], [ - 1, 0.19, 0.86, 0.68 ], [ 0.5, 0.19, 0.84, 0.68 ], [ 1.05, 0.19, 0.75, 0.66 ], [ 1.29, 0.23, 0.66, 0.6 ], [ 1.36, 0.3, 0.56, 0.52 ] ], 4.2, 0.5 ) );
		addHull( s, cabin );
		s.add( cabin.patch( 0.2, 0.65, 40, 140, { lift: 0.012 } ), GLASS );
		s.add( cabin.patch( - 1.2, - 1.0, 42, 138, { lift: 0.012 } ), GLASS );
		sideGlass( s, cabin, - 0.22, [ 0.5, 0.18 ], 9, 38 );
		sideGlass( s, cabin, [ - 0.98, - 0.84 ], - 0.3, 9, 38 );
		s.box( [ 1.0, 0.04, 0.16 ], undefined, { at: [ 0, 1.17, - 1.04 ], rotate: [ - 0.12, 0, 0 ] } );
		s.box( [ 0.66, 0.1, 0.05 ], DARK, { at: [ 0, 0.6, 1.325 ] } ).box( [ 0.66, 0.018, 0.06 ], CHROME, { at: [ 0, 0.6, 1.33 ] } );
		s.box( [ 0.3, 0.13, 0.1 ], CHROME, { at: [ 0.44, 0.61, 1.255 ], rotate: [ 0, 0.3, 0 ], mirror: true } ).box( [ 0.22, 0.085, 0.1 ], LAMP, { at: [ 0.45, 0.61, 1.265 ], rotate: [ 0, 0.3, 0 ], mirror: true } );
		s.box( [ 0.9, 0.12, 0.06 ], DARK, { at: [ 0, 0.34, 1.32 ] } ).box( [ 0.28, 0.09, 0.03 ], PLATE, { at: [ 0, 0.45, 1.375 ] } );
		s.box( [ 0.2, 0.2, 0.08 ], TAIL, { at: [ 0.48, 0.66, - 1.31 ], rotate: [ 0, - 0.2, 0 ], mirror: true } );
		s.box( [ 0.9, 0.12, 0.05 ], DARK, { at: [ 0, 0.32, - 1.34 ] } ).box( [ 0.3, 0.1, 0.03 ], PLATE, { at: [ 0, 0.57, - 1.37 ] } );
		s.box( [ 0.02, 0.03, 1.3 ], DARK, { at: [ 0.68, 0.5, - 0.05 ], mirror: true } );
		return { radius: 0.28, width: 0.18, front: 0.86, back: - 0.8, track: 0.56, hub: CHROME, mirrors: [ 0.66, 0.88, 0.45 ] };

	},

	// Bajo y ancho atrás, faros redondos sobre los guardabarros y techo que cae hasta la cola.
	sport( s ) {

		const cabin = new Hull( [ [ - 1.22, 0.56, 0.62, 0.4 ], [ - 0.85, 0.56, 0.82, 0.48 ], [ - 0.4, 0.56, 1.01, 0.52 ], [ 0, 0.56, 1.07, 0.53 ], [ 0.22, 0.56, 1.01, 0.53 ], [ 0.66, 0.56, 0.7, 0.52 ] ], 2.6, 0 );
		addHull( s, new Hull( [ [ - 1.42, 0.34, 0.5, 0.5 ], [ - 1.33, 0.24, 0.62, 0.64 ], [ - 1.05, 0.18, 0.7, 0.73 ], [ - 0.6, 0.17, 0.76, 0.74 ], [ - 0.05, 0.17, 0.72, 0.66 ], [ 0.6, 0.17, 0.68, 0.67 ], [ 1, 0.18, 0.59, 0.67 ], [ 1.28, 0.22, 0.47, 0.58 ], [ 1.38, 0.28, 0.38, 0.46 ] ], 2.9, 0.5 ) );
		addHull( s, cabin );
		s.ball( [ 0.17, 0.14, 0.42 ], undefined, { at: [ 0.46, 0.585, 0.82 ], rotate: [ 0.12, 0, 0 ], mirror: true } );
		s.add( cabin.patch( 0.2, 0.62, 34, 146, { lift: 0.012 } ), GLASS );
		s.add( cabin.patch( - 0.88, - 0.48, 50, 130, { lift: 0.012 } ), GLASS );
		sideGlass( s, cabin, - 0.18, [ 0.44, 0.16 ], 14, 48 );
		sideGlass( s, cabin, [ - 0.78, - 0.48 ], - 0.25, 14, 46 );
		s.ball( [ 0.115, 0.115, 0.05 ], CHROME, { at: [ 0.46, 0.575, 1.17 ], rotate: [ - 0.6, 0, 0 ], mirror: true } ).ball( [ 0.09, 0.09, 0.05 ], LAMP, { at: [ 0.46, 0.583, 1.185 ], rotate: [ - 0.6, 0, 0 ], mirror: true } );
		s.box( [ 0.8, 0.05, 0.24 ], undefined, { at: [ 0, 0.75, - 1.2 ], rotate: [ 0.28, 0, 0 ] } ).box( [ 0.7, 0.03, 0.2 ], DARK, { at: [ 0, 0.755, - 1.02 ], rotate: [ - 0.34, 0, 0 ] } );
		s.box( [ 1.04, 0.07, 0.06 ], TAIL, { at: [ 0, 0.55, - 1.385 ] } );
		s.box( [ 0.9, 0.09, 0.08 ], DARK, { at: [ 0, 0.29, 1.32 ] } ).box( [ 0.94, 0.1, 0.06 ], DARK, { at: [ 0, 0.31, - 1.36 ] } );
		s.add( disc( 0.05, 0.1 ), CHROME, { at: [ 0.3, 0.25, - 1.38 ], mirror: true } ).box( [ 0.3, 0.08, 0.03 ], PLATE, { at: [ 0, 0.44, - 1.42 ] } );
		s.box( [ 0.04, 0.06, 1.1 ], DARK, { at: [ 0.65, 0.24, 0 ], mirror: true } );
		return { radius: 0.29, width: 0.2, front: 0.88, back: - 0.8, track: 0.58, hub: CHROME, mirrors: [ 0.63, 0.78, 0.42 ] };

	},

	// Capó largo, cabina atrás y dos franjas.
	muscle( s ) {

		const body = new Hull( [ [ - 1.46, 0.36, 0.66, 0.56 ], [ - 1.4, 0.24, 0.75, 0.66 ], [ - 1, 0.18, 0.8, 0.71 ], [ - 0.2, 0.18, 0.78, 0.7 ], [ 0.6, 0.18, 0.77, 0.7 ], [ 1.25, 0.2, 0.72, 0.68 ], [ 1.45, 0.24, 0.68, 0.64 ], [ 1.5, 0.32, 0.6, 0.56 ] ], 4.4, 0.55 );
		const cabin = new Hull( [ [ - 1.2, 0.64, 0.74, 0.5 ], [ - 0.75, 0.64, 1.02, 0.52 ], [ - 0.4, 0.64, 1.1, 0.53 ], [ - 0.1, 0.64, 1.07, 0.54 ], [ 0.34, 0.64, 0.76, 0.54 ] ], 3.2, 0 );
		const light = _c.setHex( s.paint ).getHSL( {} ).l > 0.8 ? DARK : 0xffffff;
		addHull( s, body );
		addHull( s, cabin );
		for ( const a of [ 80, 94 ] ) {

			s.add( body.patch( 0.33, 1.44, a, a + 6, { lift: 0.008, nz: 12, na: 2 } ), light );
			s.add( body.patch( - 1.4, - 1.18, a, a + 6, { lift: 0.008, nz: 6, na: 2 } ), light );
			s.add( cabin.patch( - 0.68, - 0.12, a - 2, a + 6, { lift: 0.01, na: 2 } ), light );

		}
		s.add( cabin.patch( - 0.1, 0.31, 38, 142, { lift: 0.012 } ), GLASS ).add( cabin.patch( - 1.1, - 0.76, 46, 134, { lift: 0.012 } ), GLASS );
		sideGlass( s, cabin, [ - 0.72, - 0.54 ], [ 0.14, - 0.1 ], 11, 42 );
		s.box( [ 1.16, 0.2, 0.05 ], DARK, { at: [ 0, 0.53, 1.485 ] } ).add( disc( 0.08, 0.05 ), LAMP, { at: [ 0.46, 0.53, 1.5 ], mirror: true } ).add( disc( 0.06, 0.05 ), LAMP, { at: [ 0.29, 0.53, 1.5 ], mirror: true } );
		s.box( [ 1.3, 0.08, 0.1 ], CHROME, { at: [ 0, 0.34, 1.48 ] } ).box( [ 1.3, 0.08, 0.1 ], CHROME, { at: [ 0, 0.36, - 1.45 ] } );
		s.box( [ 0.36, 0.11, 0.05 ], TAIL, { at: [ 0.38, 0.56, - 1.455 ], mirror: true } ).box( [ 0.26, 0.09, 0.03 ], PLATE, { at: [ 0, 0.54, - 1.48 ] } );
		return { radius: 0.3, width: 0.21, front: 0.92, back: - 0.82, track: 0.58, hub: CHROME, mirrors: [ 0.65, 0.82, 0.1 ] };

	},

	// Furgoneta alta de dos tonos.
	van( s ) {

		const cabin = new Hull( [ [ - 1.3, 0.72, 0.9, 0.56 ], [ - 1.22, 0.72, 1.3, 0.6 ], [ - 1, 0.72, 1.44, 0.61 ], [ 0.6, 0.72, 1.45, 0.61 ], [ 0.9, 0.72, 1.32, 0.6 ], [ 1.2, 0.72, 0.84, 0.57 ] ], 4.4, 0 );
		addHull( s, new Hull( [ [ - 1.36, 0.34, 0.7, 0.54 ], [ - 1.3, 0.22, 0.84, 0.64 ], [ - 1, 0.18, 0.88, 0.67 ], [ 0.9, 0.18, 0.88, 0.67 ], [ 1.22, 0.22, 0.84, 0.62 ], [ 1.33, 0.34, 0.7, 0.5 ] ], 3.8, 0.55 ) );
		addHull( s, cabin, 0xf1f1ee );
		s.add( cabin.patch( 0.9, 1.17, 42, 138, { lift: 0.012 } ), GLASS ).add( cabin.patch( - 1.28, - 1.2, 40, 140, { lift: 0.012 } ), GLASS );
		sideGlass( s, cabin, 0.42, [ 1.02, 0.82 ], 8, 34 );
		sideGlass( s, cabin, - 0.32, 0.32, 8, 34 );
		sideGlass( s, cabin, - 1.04, - 0.42, 8, 34 );
		s.add( disc( 0.115, 0.1 ), CHROME, { at: [ 0.38, 0.6, 1.29 ], mirror: true } ).add( disc( 0.09, 0.12 ), LAMP, { at: [ 0.38, 0.6, 1.3 ], mirror: true } );
		s.box( [ 1.16, 0.09, 0.1 ], CHROME, { at: [ 0, 0.33, 1.3 ] } ).box( [ 1.16, 0.09, 0.1 ], CHROME, { at: [ 0, 0.33, - 1.34 ] } );
		s.box( [ 0.1, 0.2, 0.05 ], TAIL, { at: [ 0.5, 0.64, - 1.32 ], mirror: true } ).box( [ 0.3, 0.1, 0.03 ], PLATE, { at: [ 0, 0.52, - 1.38 ] } );
		s.box( [ 0.8, 0.04, 1.2 ], DARK, { at: [ 0, 1.52, - 0.25 ] } ).box( [ 0.05, 0.1, 1.1 ], DARK, { at: [ 0.34, 1.47, - 0.25 ], mirror: true } );
		return { radius: 0.28, width: 0.18, front: 0.82, back: - 0.8, track: 0.55, hub: CHROME, mirrors: [ 0.66, 0.98, 0.86 ] };

	},

};

function buildCustom( chassis, paint ) {

	const s = new Shape( paint );
	const { radius, width, front, back, track, hub, mirrors } = BUILD[ chassis ]( s );

	// Hueco oscuro detrás de cada rueda, para que se lea el guardabarros.
	const arch = new THREE.CylinderGeometry( radius + 0.055, radius + 0.055, 0.3, 24 ).rotateZ( Math.PI / 2 );
	for ( const z of [ front, back ] ) s.add( arch, DARK, { at: [ track - 0.045, radius + 0.02, z ], mirror: true } );
	s.ball( [ 0.08, 0.055, 0.05 ], paint, { at: mirrors, mirror: true } );

	const group = new THREE.Group();
	const body = s.mesh( BODY_Y );
	body.name = 'body';
	body.position.y = BODY_Y;
	group.add( body );

	const tyre = wheel( radius, width, hub );

	for ( const [ name, x, z ] of [ [ 'wheel-front-left', track, front ], [ 'wheel-front-right', - track, front ], [ 'wheel-back-left', track, back ], [ 'wheel-back-right', - track, back ] ] ) {

		const w = tyre.clone();
		w.name = name;
		w.position.set( x + Math.sign( x ) * 0.045, radius, z );
		group.add( w );

	}

	group.scale.setScalar( 0.5 );
	return group;

}

// ─── Repintar las camionetas del kit ──────────────────────

// El kit pinta con una textura de muestras de color: se pasa a color por vértice
// y se cambian los que tienen el tono de la carrocería.
function repaint( model, pixels, paint, hue ) {

	const group = model.clone();
	const target = new THREE.Color().setHex( paint ), sample = new THREE.Color(), hsl = {};

	group.traverse( ( node ) => {

		if ( ! node.isMesh ) return;
		const g = node.geometry.clone();
		const uv = g.attributes.uv, colors = new Float32Array( uv.count * 3 );
		const all = [];

		for ( let i = 0; i < uv.count; i ++ ) {

			const x = Math.min( pixels.width - 1, Math.floor( ( uv.getX( i ) % 1 + 1 ) % 1 * pixels.width ) );
			const y = Math.min( pixels.height - 1, Math.floor( ( uv.getY( i ) % 1 + 1 ) % 1 * pixels.height ) );
			const o = ( y * pixels.width + x ) * 4, d = pixels.data;
			sample.setRGB( d[ o ] / 255, d[ o + 1 ] / 255, d[ o + 2 ] / 255, THREE.SRGBColorSpace ).toArray( colors, i * 3 );
			sample.getHSL( hsl, THREE.SRGBColorSpace );
			const value = Math.max( d[ o ], d[ o + 1 ], d[ o + 2 ] ) / 255;
			const saturation = 1 - Math.min( d[ o ], d[ o + 1 ], d[ o + 2 ] ) / 255 / value;
			const vivid = saturation > 0.4 && ( hsl.h * 360 > 36 || hsl.h * 360 < 20 || saturation < 0.75 ); // deja fuera los faros ámbar
			all.push( { value, paint: vivid && hsl.h * 360 >= hue[ 0 ] && hsl.h * 360 <= hue[ 1 ] } );

		}

		if ( node.name === 'body' ) {

			const brightest = Math.max( ...all.filter( ( c ) => c.paint ).map( ( c ) => c.value ) );
			all.forEach( ( c, i ) => { if ( c.paint ) sample.copy( target ).multiplyScalar( ( c.value / brightest ) ** 1.6 ).toArray( colors, i * 3 ); } );

		}

		g.setAttribute( 'color', new THREE.BufferAttribute( colors, 3 ) );
		node.geometry = g;
		node.material = material;

	} );

	return group;

}

export class Garage {

	constructor( models, pixels ) {

		this.models = models;
		this.pixels = pixels;

	}

	build( { chassis, color } ) {

		const { hex } = COLORS[ color ];
		return CHASSIS[ chassis ].hue ? repaint( this.models[ 'vehicle-truck-' + chassis ], this.pixels, hex, CHASSIS[ chassis ].hue ) : buildCustom( chassis, hex );

	}

}

export function disposeCar( model ) {

	model.traverse( ( c ) => { if ( c.isMesh ) c.geometry.dispose(); } );

}
