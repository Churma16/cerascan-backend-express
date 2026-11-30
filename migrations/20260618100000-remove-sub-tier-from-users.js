'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.removeColumn('users', 'sub_tier');
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.addColumn('users', 'sub_tier', {
            type: Sequelize.ENUM('free', 'paid'),
            defaultValue: 'free',
            allowNull: false,
        });
    }
};
