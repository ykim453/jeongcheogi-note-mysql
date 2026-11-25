FROM mysql:8.4
CMD ["mysqld", "--innodb-buffer-pool-size=128M", "--max-connections=50", "--mysqlx=OFF"]
