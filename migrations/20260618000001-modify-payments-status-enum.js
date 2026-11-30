'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.changeColumn('payments', 'status', {
            type: Sequelize.ENUM('pending', 'settlement', 'capture', 'expire', 'deny', 'cancel'),
            allowNull: false,
            defaultValue: 'pending',
        });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.changeColumn('payments', 'status', {
            type: Sequelize.ENUM('pending', 'settlement', 'expire', 'deny'),
            allowNull: false,
            defaultValue: 'pending',
        });
    }
};
