import * as THREE from 'three';
import { rigidBody } from 'crashcat';

const _tmpVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _newZ = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3( 0, 1, 0 );

const SPEED_SCALE = 12.5;
const LINEAR_DAMP = 0.1;
export const MAX_SPEED = 1.5;
const FULL_SLIP = 0.9; // radianes de derrape que cuentan como derrape total

export const HANDLING = {
	turn: 4, // giro máximo, en radianes por segundo
	response: 8, // rapidez con que la dirección sigue al dedo
	driftBrake: 0.4, // parte de la velocidad que se pierde en un derrape total
};

function lerpAngle( a, b, t ) {

	let diff = b - a;
	while ( diff > Math.PI ) diff -= Math.PI * 2;
	while ( diff < -Math.PI ) diff += Math.PI * 2;
	return a + diff * t;

}

export class Vehicle {

	constructor() {

		this.linearSpeed = 0;
		this.angularSpeed = 0;
		this.acceleration = 0;

		this.spherePos = new THREE.Vector3( 3.5, 0.5, 5 );
		this.sphereVel = new THREE.Vector3();

		this.rigidBody = null;
		this.physicsWorld = null;

		this.modelVelocity = new THREE.Vector3();
		this.prevModelPos = new THREE.Vector3( 3.5, 0, 5 );

		this.container = new THREE.Group();
		this.bodyNode = null;
		this.wheels = [];
		this.wheelFL = null;
		this.wheelFR = null;
		this.wheelBL = null;
		this.wheelBR = null;

		this.inputX = 0;
		this.slip = 0;
		this.lastPos = new THREE.Vector3();
		this.lastQuat = new THREE.Quaternion();
		this.realPos = new THREE.Vector3();
		this.realQuat = new THREE.Quaternion();

		this.driftIntensity = 0;

	}

	init( model ) {

		if ( this.model ) this.container.remove( this.model );
		this.wheels = [];
		this.bodyNode = null;

		const vehicleModel = model.clone();
		this.model = vehicleModel;

		this.container.add( vehicleModel );

		// Find body and wheel nodes
		vehicleModel.traverse( ( child ) => {

			const name = child.name.toLowerCase();

			if ( name === 'body' ) {

				child.rotation.order = 'YXZ';
				this.bodyNode = child;

			} else if ( name.includes( 'wheel' ) ) {

				child.rotation.order = 'YXZ';
				this.wheels.push( child );

				if ( name.includes( 'front' ) && name.includes( 'left' ) ) this.wheelFL = child;
				if ( name.includes( 'front' ) && name.includes( 'right' ) ) this.wheelFR = child;
				if ( name.includes( 'back' ) && name.includes( 'left' ) ) this.wheelBL = child;
				if ( name.includes( 'back' ) && name.includes( 'right' ) ) this.wheelBR = child;

			}

			if ( child.isMesh ) {

				child.castShadow = true;
				child.receiveShadow = true;

			}

		} );

		return this.container;

	}

	heading() {

		_forward.set( 0, 0, 1 ).applyQuaternion( this.container.quaternion );
		return Math.atan2( _forward.x, _forward.z );

	}

	// input.x: giro, de -1 (izquierda) a 1 (derecha). input.power: acelerador, de 0 a 1.
	update( dt, input ) {

		const H = HANDLING;
		this.inputX = input.x;

		// Derrape: ángulo entre hacia dónde apunta el auto y hacia dónde se mueve.
		const speed = Math.hypot( this.sphereVel.x, this.sphereVel.z );
		_forward.set( 0, 0, 1 ).applyQuaternion( this.container.quaternion );
		const cos = speed > 2 ? ( _forward.x * this.sphereVel.x + _forward.z * this.sphereVel.z ) / speed : 1;
		this.slip = Math.min( 1, Math.acos( THREE.MathUtils.clamp( cos, - 1, 1 ) ) / FULL_SLIP );

		const steeringGrip = THREE.MathUtils.clamp( Math.abs( this.linearSpeed ), 0.2, 1.0 );
		this.angularSpeed = THREE.MathUtils.lerp( this.angularSpeed, - this.inputX * steeringGrip * H.turn, dt * H.response );
		this.container.rotateY( this.angularSpeed * dt );

		// Acelera solo; cuanto más derrapa, más se frena.
		const target = input.power * MAX_SPEED * ( 1 - H.driftBrake * this.slip );
		this.linearSpeed = THREE.MathUtils.lerp( this.linearSpeed, target, dt * ( target < this.linearSpeed ? 3 : 1.5 ) );

		_tmpVec.set( 0, 1, 0 ).applyQuaternion( this.container.quaternion );

		if ( _tmpVec.y > 0.5 ) {

			const targetQuat = this.alignWithY( this.container.quaternion, _up );
			this.container.quaternion.slerp( targetQuat, 0.2 );

		}

		this.linearSpeed *= Math.max( 0, 1 - LINEAR_DAMP * dt );

		if ( this.rigidBody ) {

			_forward.set( 0, 0, 1 ).applyQuaternion( this.container.quaternion );
			_forward.y = 0;
			_forward.normalize();

			_right.set( 1, 0, 0 ).applyQuaternion( this.container.quaternion );
			_right.y = 0;
			_right.normalize();

			const angvel = this.rigidBody.motionProperties.angularVelocity;
			const drive = this.linearSpeed * 100 * dt;

			rigidBody.setAngularVelocity( this.physicsWorld, this.rigidBody, [
				angvel[ 0 ] + _right.x * drive,
				angvel[ 1 ],
				angvel[ 2 ] + _right.z * drive
			] );

			const pos = this.rigidBody.position;
			this.spherePos.set( pos[ 0 ], pos[ 1 ], pos[ 2 ] );

			const vel = this.rigidBody.motionProperties.linearVelocity;
			this.sphereVel.set( vel[ 0 ], vel[ 1 ], vel[ 2 ] );

		}

		this.acceleration = THREE.MathUtils.lerp(
			this.acceleration,
			this.linearSpeed + ( 0.25 * this.linearSpeed * Math.abs( this.linearSpeed ) ),
			dt
		);

		if ( this.spherePos.y < - 10 ) {

			this.reset( this.spawn );

		}

		this.container.position.set(
			this.spherePos.x,
			this.spherePos.y - 0.5,
			this.spherePos.z
		);

		if ( dt > 0 ) {

			this.modelVelocity.subVectors( this.container.position, this.prevModelPos ).divideScalar( dt );
			this.prevModelPos.copy( this.container.position );

		}

		this.updateBody( dt );
		this.updateWheels( dt );

		this.driftIntensity = Math.abs( this.linearSpeed - this.acceleration ) +
			( this.bodyNode ? Math.abs( this.bodyNode.rotation.z ) * 2 : 0 ) + this.slip * 0.6;

	}

	// Coloca el auto parado en { x, z, angle }.
	reset( pose ) {

		this.spawn = pose;
		rigidBody.setPosition( this.physicsWorld, this.rigidBody, [ pose.x, 0.5, pose.z ], true );
		rigidBody.setLinearVelocity( this.physicsWorld, this.rigidBody, [ 0, 0, 0 ] );
		rigidBody.setAngularVelocity( this.physicsWorld, this.rigidBody, [ 0, 0, 0 ] );

		this.spherePos.set( pose.x, 0.5, pose.z );
		this.sphereVel.set( 0, 0, 0 );
		this.modelVelocity.set( 0, 0, 0 );
		this.linearSpeed = this.angularSpeed = this.acceleration = this.driftIntensity = this.slip = 0;
		this.container.quaternion.setFromAxisAngle( _up, pose.angle );
		this.container.position.set( pose.x, 0, pose.z );
		this.prevModelPos.copy( this.container.position );
		this.lastPos.copy( this.container.position );
		this.lastQuat.copy( this.container.quaternion );

	}

	// Entre dos pasos de física se dibuja un punto intermedio para que se vea fluido.
	showBetween( alpha ) {

		this.realPos.copy( this.container.position );
		this.realQuat.copy( this.container.quaternion );
		this.container.position.lerpVectors( this.lastPos, this.realPos, alpha );
		this.container.quaternion.slerpQuaternions( this.lastQuat, this.realQuat, alpha );

	}

	showReal() {

		this.container.position.copy( this.realPos );
		this.container.quaternion.copy( this.realQuat );

	}

	alignWithY( quaternion, newY ) {

		_zAxis.set( 0, 0, 1 ).applyQuaternion( quaternion );
		const xAxis = _tmpVec.crossVectors( _zAxis, newY ).negate().normalize();
		_newZ.crossVectors( xAxis, newY ).normalize();

		_mat4.makeBasis( xAxis, newY, _newZ );
		return _quat.setFromRotationMatrix( _mat4 );

	}

	updateBody( dt ) {

		if ( ! this.bodyNode ) return;

		this.bodyNode.rotation.x = lerpAngle(
			this.bodyNode.rotation.x,
			-( this.linearSpeed - this.acceleration ) / 6,
			dt * 10
		);

		this.bodyNode.rotation.z = lerpAngle(
			this.bodyNode.rotation.z,
			-( this.inputX / 5 ) * this.linearSpeed,
			dt * 5
		);

		this.bodyNode.position.y = THREE.MathUtils.lerp( this.bodyNode.position.y, 0.3, dt * 5 );

	}

	updateWheels( dt ) {

		for ( const wheel of this.wheels ) {

			wheel.rotation.x += this.acceleration;

		}

		if ( this.wheelFL ) {

			this.wheelFL.rotation.y = lerpAngle( this.wheelFL.rotation.y, -this.inputX / 1.5, dt * 10 );

		}

		if ( this.wheelFR ) {

			this.wheelFR.rotation.y = lerpAngle( this.wheelFR.rotation.y, -this.inputX / 1.5, dt * 10 );

		}

	}

}
